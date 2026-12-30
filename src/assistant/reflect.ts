// Conversational reflections: the assistant asks a few questions about an
// event, task, meal, purchase… and saves your answers, in your words, as
// that item's notes. It never adds opinions you didn't give.
import type { AppState, ReflectTarget, Review } from '../core/types';
import { act, getState, now as clock } from '../store/store';
import { dateKey, hhmm, toMin } from '../core/time';
import { io, type Option } from './engine';
import { assistOf } from './levels';
import { pick } from './voice';

type Q = { id: string; q: (t: ReflectTarget) => string; opts?: string[]; photo?: boolean; when?: (ans: Record<string, string>) => boolean };
const S = () => getState();

const BANK: Record<string, Q[]> = {
  social: [
    { id: 'how', q: (t) => `How was ${t.title.toLowerCase().replace(/^(dinner|lunch|drinks|coffee) with/, '$1 with')}?`, opts: ['Amazing', 'Really good', 'Okay', 'Not great'] },
    { id: 'where', q: () => 'Where did you end up going?' },
    { id: 'what', q: () => 'What did you get up to? (Or order!)' },
    { id: 'again', q: () => 'Would you go back?', opts: ['Definitely', 'Maybe', 'Probably not'], when: (a) => !!a.where },
    { id: 'best', q: () => 'Best part?', when: (a) => /amazing|good/i.test(a.how ?? '') },
    { id: 'hard', q: () => 'What made it not great?', when: (a) => /not great|okay/i.test(a.how ?? '') },
    { id: 'else', q: () => 'Anything else worth remembering?' },
    { id: 'photo', q: () => 'Want to add a photo?', photo: true },
  ],
  appointment: [
    { id: 'how', q: (t) => `How did ${t.title.toLowerCase()} go?`, opts: ['Fine', 'Good news', 'Not great'] },
    { id: 'said', q: () => 'Anything they told you that you want to remember?' },
    { id: 'follow', q: () => 'Any follow-up to do? (I’ll make it a task.)' },
  ],
  work: [
    { id: 'how', q: () => 'How was work?', opts: ['Great', 'Fine', 'Long', 'Rough'] },
    { id: 'notable', q: () => 'Anything notable happen?' },
    { id: 'energy', q: () => 'How drained are you?', opts: ['Fine', 'A bit', 'Very'] },
  ],
  class: [
    { id: 'covered', q: () => 'What did you cover?' },
    { id: 'review', q: () => 'Anything to review later? (I’ll make it a task.)' },
    { id: 'how', q: () => 'How did it go?', opts: ['Got it', 'Bit confused', 'Lost'] },
  ],
  task: [
    { id: 'how', q: (t) => `You finished “${t.title}”! How did it go?`, opts: ['Easy', 'Fine', 'Hard'] },
    { id: 'long', q: () => 'Roughly how long did it actually take?', opts: ['15 min', '30 min', '1 hour', '2+ hours'] },
    { id: 'next', q: () => 'Anything to remember for next time?' },
  ],
  food: [
    { id: 'how', q: (t) => `How was ${t.title.toLowerCase()}?`, opts: ['So good', 'Fine', 'Meh'] },
    { id: 'where', q: () => 'Homemade, or from somewhere?' },
    { id: 'again', q: () => 'Would you have it again?', opts: ['Yes', 'Maybe', 'No'] },
    { id: 'photo', q: () => 'Photo of it?', photo: true },
  ],
  purchase: [
    { id: 'happy', q: (t) => `Happy with ${t.title.toLowerCase()}?`, opts: ['Love it', 'It’s fine', 'Regret it'] },
    { id: 'why', q: () => 'What’s it for?' },
  ],
  day: [
    { id: 'best', q: () => 'Best moment of today?' },
    { id: 'remember', q: () => 'Anything future you would want to remember about today?' },
    { id: 'photo', q: () => 'A photo from today?', photo: true },
  ],
  goal: [
    { id: 'feel', q: (t) => `You did it: “${t.title}”! How does it feel?` },
    { id: 'hardest', q: () => 'What was the hardest part?' },
    { id: 'helped', q: () => 'What helped most?' },
    { id: 'reward', q: () => 'How will you celebrate?' },
    { id: 'photo', q: () => 'A photo to go with your trophy?', photo: true },
  ],
};
const LABEL: Record<string, string> = { how: 'How it went', where: 'Where', what: 'What', again: 'Again?', best: 'Best part', hard: 'Not great because', else: 'Also', said: 'They said', follow: 'Follow-up', notable: 'Notable', energy: 'Energy', covered: 'Covered', review: 'To review', long: 'Took', next: 'Next time', happy: 'Happy with it', why: 'For', remember: 'Remember', feel: 'Feels', hardest: 'Hardest part', helped: 'What helped', reward: 'Celebrating' };

export function bankFor(t: ReflectTarget, s: AppState = S()) {
  if (t.kind === 'event') { const ev = s.events.find((e) => e.id === t.id); return BANK[ev?.kind === 'appointment' ? 'appointment' : ev?.kind === 'work' ? 'work' : ev?.kind === 'class' || ev?.kind === 'study' ? 'class' : 'social']; }
  return BANK[t.kind] ?? BANK.task;
}
const depthN = () => { const r = assistOf().reflect; const d = r?.depth ?? (((assistOf().dials?.curiosity ?? 3) >= 4) ? 'detailed' : (assistOf().dials?.curiosity ?? 3) <= 2 ? 'quick' : 'regular'); return d === 'quick' ? 2 : d === 'regular' ? 4 : d === 'random' ? 2 + Math.floor(Math.random() * 4) : 10; };

/** Run a reflection. Answers are saved, in the user's words, as the item's notes. */
export async function reflect(t: ReflectTarget, resume?: { q: string; a: string }[]) {
  const ans: Record<string, string> = {}; const out: { q: string; a: string }[] = [...(resume ?? [])];
  let photoId: string | undefined; let asked = out.length; const limit = depthN();
  act((s: AppState) => { if (s.assist) s.assist.activeReflection = { target: t, answers: out }; });
  for (const q of bankFor(t)) {
    if (asked >= limit && !q.photo) continue;
    if (q.when && !q.when(ans)) continue;
    if (out.some((x) => x.q === q.q(t))) continue;
    if (q.photo) { const a = await io.ask(q.q(t), { kind: 'photo' }); if (typeof a === 'string') photoId = a; continue; }
    const a = q.opts ? await io.ask(q.q(t), { kind: 'choice', options: q.opts.map((o) => ({ label: o, value: o })) as Option[], free: true }) : await io.ask(q.q(t), { kind: 'text', placeholder: 'Type or talk…', skipLabel: 'Skip' });
    if (a == null) { if (io.mode() === 'idle' && asked === 0) break; continue; }
    const v = String(a).trim(); if (!v) continue;
    ans[q.id] = v; out.push({ q: LABEL[q.id] ?? q.q(t), a: v }); asked++;
    act((s: AppState) => { if (s.assist?.activeReflection) s.assist.activeReflection.answers = [...out]; });
  }
  act((s: AppState) => { if (s.assist) delete s.assist.activeReflection; });
  if (!out.length && !photoId) { io.say('No worries, nothing saved.'); return; }
  const draft = out.map((x) => `${x.q}: ${x.a}`).join('\n');
  const edited = await io.ask('Here’s your note. Edit anything, then save:', { kind: 'edit', value: draft });
  if (edited == null) { io.say('Okay, didn’t save it.'); return; }
  saveNote(t, String(edited), photoId);
  if (ans.follow || ans.review) { const { createTask } = await import('../core/commands'); createTask({ title: (ans.follow ?? ans.review)!.replace(/^./, (c) => c.toUpperCase()) }); io.say('Added that follow-up to your to-dos.'); }
  io.say(pick(['Saved to your notes ✨', 'Filed it away 📔', 'Saved. Future you will love this.']));
}

/** Append a dated note block to the item (never overwrites what's there). */
export function saveNote(t: ReflectTarget, text: string, photoId?: string) {
  const stamp = `— ${new Date(clock()).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  const add = (prev?: string) => (prev ? `${prev}\n\n${stamp}\n${text}` : `${stamp}\n${text}`);
  act((s: AppState) => {
    if (t.kind === 'event') { const e = s.events.find((x) => x.id === t.id); if (e) e.notes = add(e.notes); }
    else if (t.kind === 'task') { const x = s.tasks.find((y) => y.id === t.id); if (x) x.notes = add(x.notes); }
    else if (t.kind === 'food') { const x = s.food.find((y) => y.id === t.id); if (x) { x.notes = add(x.notes); if (photoId) x.photoId ??= photoId; } }
    else if (t.kind === 'purchase') { const x = s.transactions.find((y) => y.id === t.id); if (x) x.notes = add(x.notes); }
    else if (t.kind === 'goal') { const g = s.goals?.find((y) => y.id === t.id); if (g) { (g.reflections ??= []).push(text); if (photoId) (g.photoIds ??= []).push(photoId); } }
    else if (t.kind === 'day') { const d = t.date ?? dateKey(clock()); const prev = s.journal[d]?.text; s.journal[d] = { text: prev ? `${prev}\n\n${text}` : text, updatedAt: clock() }; }
    if (photoId && t.kind !== 'goal' && t.kind !== 'food') s.photos.push({ id: `ph${Date.now()}`, kind: 'ootd', date: t.date ?? dateKey(clock()), photoId, note: `${t.title}${text ? `: ${text.split('\n')[0]}` : ''}`, tags: ['memory', t.kind] });
  });
}

/** Events that ended today and haven't been reflected on (for prompts). */
export function reflectable(s: AppState = S(), now = clock()): ReflectTarget | null {
  const r = assistOf(s).reflect; if (r?.when === 'never') return null;
  const off = new Set(r?.off ?? []);
  const t = dateKey(now); const m = toMin(hhmm(now));
  const ev = s.events.filter((e) => e.schedule.start === t && e.schedule.endTime && toMin(e.schedule.endTime) <= m && toMin(e.schedule.endTime) > m - 6 * 60 && !e.notes && !off.has(e.kind) && e.schedule.rec.kind === 'none')
    .sort((a, b) => (b.schedule.endTime ?? '').localeCompare(a.schedule.endTime ?? ''))[0];
  return ev ? { kind: 'event', id: ev.id, date: t, title: ev.title } : null;
}

// ── media interviews ────────────────────────────────────────
type MQ = { id: string; q: string; opts?: string[]; for?: RegExp; when?: (rating: number | undefined, a: Record<string, string>) => boolean; tier: 1 | 2 | 3 };
const MEDIA_Q: MQ[] = [
  { id: 'rating', q: 'What would you rate it, out of 5?', opts: ['1', '2', '3', '4', '5'], tier: 1 },
  { id: 'why', q: 'What made you choose that rating?', tier: 1 },
  { id: 'fav', q: 'What was your favourite part?', when: (r) => (r ?? 3) >= 3, tier: 2 },
  { id: 'disappoint', q: 'What disappointed you?', when: (r) => (r ?? 3) <= 2, tier: 2 },
  { id: 'least', q: 'Least favourite part?', when: (r) => (r ?? 3) >= 3, tier: 3 },
  { id: 'character', q: 'Favourite character?', for: /movie|show|episode|book|audiobook|game/, tier: 2 },
  { id: 'ending', q: 'What did you think of the ending?', for: /movie|show|book|audiobook|game/, tier: 3 },
  { id: 'learn', q: 'Did you learn anything?', for: /documentary|podcast|youtube|book|audiobook/, tier: 2 },
  { id: 'track', q: 'Favourite track?', for: /music|album/, tier: 2 },
  { id: 'quote', q: 'Any memorable quote or line?', tier: 3 },
  { id: 'feel', q: 'How did it make you feel?', tier: 3 },
  { id: 'recommend', q: 'Would you recommend it?', opts: ['Yes', 'To the right person', 'No'], tier: 2 },
  { id: 'revisit', q: 'Would you revisit it?', opts: ['Yes', 'Maybe', 'No'], tier: 3 },
  { id: 'try', q: 'Anything you want to look up or try because of it?', tier: 3 },
];
const MEDIA_LABEL: Record<string, string> = { rating: 'Rating', why: 'Why', fav: 'Favourite part', disappoint: 'Disappointing', least: 'Least favourite', character: 'Favourite character', ending: 'The ending', learn: 'Learned', track: 'Favourite track', quote: 'Quote', feel: 'Made me feel', recommend: 'Recommend?', revisit: 'Revisit?', try: 'Want to try' };

export async function interviewMedia(target: { coll: 'books' | 'movies'; id: string }, depth: 'quick' | 'regular' | 'detailed' | 'random' = 'regular') {
  const s = S(); const item = target.coll === 'books' ? s.books.find((b) => b.id === target.id) : s.movies.find((m) => m.id === target.id);
  if (!item) return;
  const kind = target.coll === 'books' ? ((item as { audiobook?: boolean }).audiobook ? 'audiobook' : 'book') : ((item as { kind?: string }).kind ?? 'movie');
  const maxTier = depth === 'quick' ? 1 : depth === 'regular' ? 2 : 3;
  let pool = MEDIA_Q.filter((q) => q.tier <= maxTier && (!q.for || q.for.test(kind)));
  if (depth === 'random') pool = [MEDIA_Q[0], ...MEDIA_Q.slice(1).filter((q) => !q.for || q.for.test(kind)).sort(() => Math.random() - 0.5).slice(0, 4)];
  io.say(`Let’s talk about “${item.title}” 🎬`);
  let rating: number | undefined = item.rating; const a: Record<string, string> = {}; const answers: { q: string; a: string }[] = [];
  for (const q of pool) {
    if (q.when && !q.when(rating, a)) continue;
    const v = q.opts ? await io.ask(q.q, { kind: 'choice', options: q.opts.map((o) => ({ label: q.id === 'rating' ? '★'.repeat(Number(o)) : o, value: o })), free: true }) : await io.ask(q.q, { kind: 'text', placeholder: 'Type or talk…', skipLabel: 'Skip' });
    if (v == null) continue;
    const txt = String(v).trim(); if (!txt) continue;
    if (q.id === 'rating') { const n = Number(txt.match(/\d(\.\d)?/)?.[0]); if (n >= 0 && n <= 5) rating = n; }
    a[q.id] = txt; answers.push({ q: MEDIA_LABEL[q.id], a: q.id === 'rating' && rating != null ? `${rating}/5` : txt });
  }
  if (!answers.length) { io.say('Okay, nothing saved.'); return; }
  const draft = `${item.title}${rating != null ? ` · ${'★'.repeat(Math.round(rating))}` : ''}\n\n` + answers.filter((x) => x.q !== 'Rating').map((x) => `${x.q}: ${x.a}`).join('\n');
  const edited = await io.ask('Here’s your review. Edit anything, then save:', { kind: 'edit', value: draft, saveLabel: 'Save review' });
  if (edited == null) { io.say('Didn’t save it.'); return; }
  saveReview(target, { rating, answers, text: String(edited) });
  io.say(pick(['Review saved 📚', 'Saved to your reviews ✨']));
}

export function saveReview(target: { coll: 'books' | 'movies'; id: string }, r: { rating?: number; answers: { q: string; a: string }[]; text: string }) {
  act((s: AppState) => {
    const item = (target.coll === 'books' ? s.books : s.movies).find((x) => x.id === target.id) as { review?: Review; rating?: number } | undefined;
    if (!item) return;
    const prev = item.review;
    item.review = { ...r, updatedAt: clock(), history: prev ? [...(prev.history ?? []), { at: prev.updatedAt, rating: prev.rating, text: prev.text }] : [] };
    if (r.rating != null) item.rating = r.rating;
  });
}
