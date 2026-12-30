// Neura + Kill Time: "I'm bored", "15 minutes on the train", "remind me to clear my emails whenever I'm bored".
import { act, getState as S, now as clock } from '../store/store';
import { dateKey } from '../core/time';
import type { AppState, KillTime } from '../core/types';
import { KT_STARTERS, addKillTimeTask, dismiss, ktTasks, logProgress, markSuggested, readContext, recommend, type KtContext } from '../core/killtime';
import { io } from './engine';
import { SETUP_JOBS, setSetupState, setupFirst, setupJobs, setupShowCount, withLevel, type SetupJob } from '../core/setup';
import { readPrefs } from '../personal';

export const KT_ASK = /\b(i'?m bored|so bored|kill (some )?time|to kill|to spare|something to do|what can i (do|work on)|give me something|pick something for me|pick for me|i'?m (on the (train|bus|subway)|waiting)|waiting for (someone|my|a)|i have no energy|something easy|help me kill|no (internet|wifi|wi-fi|signal)|without (internet|wifi)|from my phone|while i'?m sitting)\b/i;
export const KT_SAVE = /^(?:remind me to |add |save |put |i need to |i want to )?(.{3,}?)\s+(?:whenever i'?m (?:bored|free)|when(?:ever)? i'?m bored|(?:to|on) my kill ?time(?: list)?|for (?:when i'?m (?:sitting around|bored|free)|my kill ?time|later free time)|next time i'?m (?:on the (?:train|bus|subway)|waiting(?: somewhere)?)|when i have (?:some )?(?:free|spare) time|when i have my (?:laptop|computer|phone))$/i;

/** Save a task for spare moments, with context guessed from the words. No deadline. */
export function saveForLater(text: string): boolean {
  const m = text.trim().replace(/[.!]+$/, '').match(KT_SAVE); if (!m) return false;
  const title = m[1].replace(/^(?:to |my )/i, '').replace(/^\w/, (c) => c.toUpperCase());
  const low = text.toLowerCase();
  const kt: Partial<KillTime> = { minutes: 10 };
  if (/train|bus|subway/.test(low)) { kt.where = ['commute']; kt.device = ['phone']; }
  if (/waiting/.test(low)) kt.where = ['waiting'];
  if (/laptop|computer/.test(low)) kt.device = ['laptop'];
  if (/phone/.test(low)) kt.device = ['phone'];
  let id = '';
  act((s: AppState) => { id = addKillTimeTask(s, title, kt).id; });
  io.receipt([io.line(`⏳ Saved “${title}” for your spare moments. No deadline.`, () => act((s: AppState) => { s.tasks = s.tasks.filter((t) => t.id !== id); }))]);
  return true;
}

const TWEAK: [string, string, (c: KtContext) => KtContext][] = [
  ['easier', 'Something easier', (c) => ({ ...c, energy: 1 })],
  ['fun', 'Something fun', (c) => ({ ...c, want: 'fun' })],
  ['offline', 'Something offline', (c) => ({ ...c, offline: true })],
];

export function killTimeChat(text: string, ctx0?: KtContext) {
  const ctx: KtContext = { ...readContext(text), ...ctx0 };
  const s = S(); const today = dateKey(clock()); const now = clock();
  if (ctx.travel === 'drive') { io.say('You’re driving, so nothing on your screen 🚗 A podcast or music is about it. I’ll have ideas when you’re parked.'); }
  const picks = recommend(s, ctx, today, now).slice(0, 5);
  // Early on, setup jobs ("Make Neurotica yours") come first.
  const jobs = setupFirst(s) && ctx.travel !== 'drive' && ctx.want !== 'fun' ? setupJobs(leveled(), { minutes: ctx.minutes, offline: ctx.offline, home: ctx.where === 'commute' || ctx.where === 'waiting' ? false : undefined, energy: ctx.energy === 1 ? 1 : undefined }).slice(0, 2) : [];
  if (!ktTasks(s).length && jobs.length) {
    io.show({ kind: 'suggest', text: 'You’ve got a little free time. Want to spend it helping me get better acquainted with your life? ♡', options: [...jobs.map((j) => ({ label: `${j.icon} ${j.title}`, value: `s:${j.id}`, hint: `~${j.minutes} min` })), { label: '🎲 Pick for me', value: 'pick' }, { label: 'Show setup activities', value: 'all' }, { label: 'Something else', value: 'other' }, { label: 'Maybe later', value: '__later' }], onPick: (v) => (v === 'other' ? starterOffer() : v === 'all' ? runSetupJob('__overview') : jobCard(v === 'pick' ? jobs[0] : SETUP_JOBS.find((x) => x.id === v.slice(2))!)) });
    return;
  }
  if (!ktTasks(s).length) { starterOffer(); return; }
  if (!picks.length) { io.say(pick0(['Nothing on your list fits that right now. Honestly? Resting is a good use of time too. 🌙', 'Nothing fits those conditions. Want to just chill? That counts.'])); return; }
  act((st: AppState) => markSuggested(st, picks.map((p) => p.task.id), now));
  const lead = ctx.minutes ? `You’ve got ${ctx.minutes} minutes to spare? Here are a few things you could knock out ♡` : ctx.where === 'commute' ? 'For the ride, here are a few things ♡' : 'Here are a few things you could do ♡';
  io.show({ kind: 'suggest', text: lead, options: [
    ...jobs.map((j) => ({ label: `${j.icon} ${j.title}`, value: `s:${j.id}`, hint: `setup · ~${j.minutes} min` })),
    ...picks.map((p) => ({ label: p.task.title, value: `t:${p.task.id}`, hint: p.why[0] })),
    { label: '🎲 Pick for me', value: 'pick' }, { label: 'Show more', value: 'more' },
    ...TWEAK.map(([v, l]) => ({ label: l, value: v })), { label: 'Let me chill', value: 'chill' },
  ], onPick: (v) => {
    if (v === 'chill') { for (const p of picks) act((st: AppState) => dismiss(st, p.task.id, 'notnow', today, clock())); io.say('Enjoy it. Rest is a valid choice 🫶'); return; }
    if (v === 'pick') return offerTask(picks[0].task.id, picks[0].why);
    if (v === 'more') return killTimeChat('', { ...ctx, exclude: [...(ctx.exclude ?? []), ...picks.map((p) => p.task.id)] });
    const tw = TWEAK.find(([x]) => x === v); if (tw) return killTimeChat('', tw[2](ctx));
    if (v.startsWith('s:')) { const j = SETUP_JOBS.find((x) => x.id === v.slice(2)); if (j) jobCard(j); return; }
    if (v.startsWith('t:')) { const p = picks.find((x) => x.task.id === v.slice(2)); if (p) offerTask(p.task.id, p.why); }
  } });
}

function offerTask(id: string, why: string[]) {
  const t = S().tasks.find((x) => x.id === id); if (!t) return;
  io.show({ kind: 'suggest', text: `${t.title}${why.length ? ` (${why.join(', ')})` : ''}. Go for it, and tell me how it went:`, options: [
    { label: 'I did a bit', value: 'bit' }, { label: 'Finished it!', value: 'done' }, { label: 'Open timer', value: 'timer' }, { label: 'Not today', value: 'today' }, { label: 'Suggest less often', value: 'less' },
  ], onPick: (v) => {
    const today = dateKey(clock());
    if (v === 'bit') { act((s: AppState) => logProgress(s, id, {}, clock())); io.say('Nice, progress saved. It’ll be here when you want to pick it up again.'); }
    if (v === 'done') { act((s: AppState) => { s.completions[`task:${id}@once`] = { at: clock() }; }); io.say('Done ✨ Look at you.'); }
    if (v === 'timer') { act((s: AppState) => { s.route = { view: 'tracker', cat: 'planning', tracker: 'killtime' } as never; }); window.dispatchEvent(new Event('neurotica:close-assistant')); }
    if (v === 'today' || v === 'less') { act((s: AppState) => dismiss(s, id, v === 'today' ? 'today' : 'less', today, clock())); io.say('Got it. No penalty, just tuning what I suggest.'); }
  } });
}
const pick0 = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

function starterOffer() {
  io.show({ kind: 'suggest', text: 'You haven’t saved anything for spare moments yet. Want a few ideas to add? (Only the ones you tap.)', options: [...KT_STARTERS.flatMap((g) => g.items.slice(0, 1).map(([t]) => ({ label: `+ ${t}`, value: t }))), { label: 'Let me chill', value: '__later' }], onPick: (v) => {
    const hit = KT_STARTERS.flatMap((g) => g.items.map((x) => ({ x, g }))).find((y) => y.x[0] === v);
    if (hit) { act((st: AppState) => { addKillTimeTask(st, hit.x[0], { ...structuredClone(hit.x[1]), category: hit.g.category }); }); io.say(`Added “${v}”. Ask me again any time.`); }
  } });
}

const leveled = () => withLevel(S(), Number(readPrefs().defaultDetailLevel ?? 3));
const AREA_WORDS: Record<string, string> = { closet: 'Closet', wardrobe: 'Closet', planner: 'Planner', money: 'Money', finances: 'Money', bills: 'Money', books: 'Reading & watching', plants: 'Home', routines: 'Routines', goals: 'Goals', skincare: 'Self-care' };

/** "What else do I need to set up?" — a few setup jobs, with buttons. */
export function setupChat(minutes?: number, areaWord?: string) {
  const area = areaWord ? AREA_WORDS[areaWord.toLowerCase()] : undefined;
  const all = setupJobs(leveled(), { minutes }).filter((j) => !area || j.area === area);
  if (!all.length) { io.say(area ? `Your ${areaWord} is set up as far as I can tell ✨ You can always add more from its page.` : 'You’re all set up for now ✨ New ideas show up when you switch on more parts of the app.'); return; }
  const jobs = all.slice(0, setupShowCount(leveled()));
  io.show({ kind: 'suggest', text: minutes ? `Something quick to set up (about ${minutes} min or less):` : area ? `Let’s work on your ${areaWord} ♡` : 'Want to spend a few minutes helping me get to know your life better? ♡ Totally optional.', options: [
    ...jobs.map((j) => ({ label: `${j.icon} ${j.title}`, value: j.id, hint: `~${j.minutes} min` })),
    { label: '🎲 Pick for me', value: '__pick' }, { label: 'Show all setup activities', value: '__all' }, { label: 'Maybe later', value: '__later' }],
    onPick: (v) => (v === '__all' ? runSetupJob('__overview') : jobCard(v === '__pick' ? jobs[0] : SETUP_JOBS.find((x) => x.id === v)!)) });
}

function jobCard(j: SetupJob) {
  const p = j.progress?.(S());
  io.show({ kind: 'suggest', text: `${j.icon} ${j.title}${p ? ` (${p.done} of ${p.of} so far)` : ''}. About ${j.minutes} min.`, options: [
    { label: p && p.done ? 'Continue' : 'Let’s do it', value: 'go' }, { label: 'Remind me another time', value: 'later' },
    ...(j.kind === 'collection' ? [{ label: 'I’m happy with what I’ve got', value: 'satisfied' }] : []), { label: 'I don’t need this', value: 'na' }],
    onPick: (v) => {
      if (v === 'go') return runSetupJob(j.id);
      const until = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
      act((s: AppState) => setSetupState(s, j.id, v === 'later' ? { status: 'later', until } : { status: v as 'satisfied' | 'na' }));
      io.say(v === 'later' ? 'No problem, I’ll bring it up another day.' : v === 'satisfied' ? 'Great, I’ll stop suggesting it.' : 'Got it, I won’t suggest that one.');
    } });
}

export async function runSetupJob(id: string) {
  if (id === '__overview') { act((s: AppState) => { s.route = { view: 'tracker', cat: 'planning', tracker: 'killtime', param: 'setup' } as never; }); window.dispatchEvent(new Event('neurotica:close-assistant')); return; }
  const j = SETUP_JOBS.find((x) => x.id === id); if (!j) return;
  act((s: AppState) => setSetupState(s, j.id, { last: clock() }));
  if ('say' in j.go) { const { send } = await import('./engine'); await send(j.go.say); return; }
  act((s: AppState) => { s.route = { view: 'tracker', cat: j.go && 'open' in j.go ? j.go.open[0] : 'planning', tracker: j.go && 'open' in j.go ? j.go.open[1] : 'killtime' } as never; });
  window.dispatchEvent(new Event('neurotica:close-assistant'));
}
