// Monthly & yearly planning and recaps. Recap numbers are worked out from
// what you logged; anything you didn't track is left out (not shown as 0).
import { useMemo, useState } from 'react';
import type { AppState, PeriodPlan } from '../core/types';
import { act, toast, useApp } from '../store/store';
import { dateKey } from '../core/time';
import * as C from '../core/commands';
import { usePhoto } from '../services/photos';
import { Button, Card, Section, cx } from '../ui/kit';
import { saveGoal } from './goals/model';

export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const shiftMonth = (k: string, n: number) => { const [y, m] = k.split('-').map(Number); return monthKey(new Date(y, m - 1 + n, 1)); };
const monthName = (k: string) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' }); };

const MONTH_SECTIONS: [string, string, string][] = [
  ['intentions', 'Intentions', 'How do I want this month to feel?'], ['word', 'Word of the month', 'One word'], ['affirmation', 'Affirmation', 'Something to tell myself'],
  ['priorities', 'Top priorities', 'One per line'], ['goals', 'Goals for the month', 'One per line (can become real goals)'], ['habitsNew', 'New habits to try', 'One per line'],
  ['more', 'Do more of', ''], ['less', 'Do less of', ''], ['budget', 'Money plan', 'Budget, big purchases, savings'], ['selfcare', 'Self-care intentions', ''],
  ['experiences', 'Experiences to have', 'One per line'], ['challenge', 'Monthly challenge', ''], ['reward', 'Reward for the month', ''],
];
const YEAR_SECTIONS: [string, string, string][] = [
  ['theme', 'Theme of the year', ''], ['word', 'Slogan or motto of the year', 'e.g. Done is better than perfect'], ['resolutions', 'Resolutions', 'One per line'], ['goals', 'Big goals', 'One per line (can become real goals)'],
  ['start', 'Things to start', 'One per line'], ['finish', 'Things to finish', 'One per line'], ['strive', 'What I’m striving for', 'One per line'],
  ['try', 'Things to try', ''], ['places', 'Places to visit', ''], ['skills', 'Skills to learn', ''], ['money', 'Money aspirations', ''], ['school', 'School / career aspirations', ''],
  ['growth', 'Personal growth', ''], ['experiences', 'Experiences to have', ''], ['leave', 'Things to leave behind', ''], ['bucket', 'Bucket list', 'One per line'],
];
export const RECAP_Q = ['What are you proud of?', 'What surprised you?', 'What challenged you?', 'What did you learn?', 'Favourite memory?', 'Favourite purchase?', 'Favourite piece of media?', 'What brought you joy?', 'What drained you?', 'What would you change?', 'What deserves a celebration?', 'Which goals carry forward?', 'What should we adjust or let go of?'];

export function getPeriod(s: AppState, key: string, kind: PeriodPlan['kind']): PeriodPlan { return s.periods?.[key] ?? { key, kind, sections: {}, createdAt: Date.now() }; }
export function setPeriod(key: string, kind: PeriodPlan['kind'], f: (p: PeriodPlan) => void) {
  act((s: AppState) => { const m = (s.periods ??= {}); const p = m[key] ?? { key, kind, sections: {}, createdAt: Date.now() }; f(p); m[key] = { ...p }; });
}

/** Stats for a date range: only the ones with something in them. */
export function stats(s: AppState, from: string, to: string) {
  const inR = (d?: string) => !!d && d >= from && d <= to;
  const keys = Object.keys(s.completions);
  const kd = (k: string) => k.split('@')[1] ?? '';
  const ts = (k: string) => dateKey(s.completions[k].at);
  const habitsDone = keys.filter((k) => k.startsWith('habit:') && inR(kd(k))).length;
  const days = Math.max(1, Math.round((+new Date(`${to}T12:00:00`) - +new Date(`${from}T12:00:00`)) / 86_400_000) + 1);
  const habitDays = Math.min(days, Math.max(0, Math.round((Math.min(Date.now(), +new Date(`${to}T23:59:00`)) - +new Date(`${from}T00:00:00`)) / 86_400_000)));
  const watched = s.movies.filter((m) => m.status === 'watched' && inR(m.watchedOn));
  const colors = Object.entries(s.colorOfDay).filter(([d]) => inR(d)).map(([, c]) => c);
  const colorCount = colors.reduce<Record<string, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {});
  const topColor = Object.entries(colorCount).sort((a, b) => b[1] - a[1])[0];
  const exp = s.transactions.filter((x) => inR(x.date) && x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  const inc = s.transactions.filter((x) => inR(x.date) && x.type === 'income').reduce((a, x) => a + x.amount, 0);
  const rated = [...s.books.filter((b) => inR(b.finishedOn)).map((b) => ({ t: b.title, r: b.rating ?? 0 })), ...watched.map((m) => ({ t: m.title, r: m.rating ?? 0 }))].filter((x) => x.r).sort((a, b) => b.r - a.r)[0];
  const list: [string, string][] = [
    ['✅ Tasks done', String(keys.filter((k) => k.startsWith('task:') && inR(ts(k))).length)],
    ['🎯 Goals achieved', String((s.goals ?? []).filter((g) => g.status === 'done' && inR(g.completedOn)).length)],
    ['🌱 Habit check-ins', habitsDone ? `${habitsDone}${s.habits.length && habitDays ? ` (${Math.round((habitsDone / (s.habits.filter((h) => !h.archived).length * habitDays)) * 100)}%)` : ''}` : '0'],
    ['☀️ Routines finished', String(keys.filter((k) => k.startsWith('routine:') && inR(kd(k))).length)],
    ['📚 Books finished', String(s.books.filter((b) => b.status === 'finished' && inR(b.finishedOn)).length)],
    ['🎬 Watched', String(watched.length)],
    ['🥂 Social plans', String(s.events.filter((e) => e.kind === 'social' && e.schedule.rec.kind === 'none' && inR(e.schedule.start)).length)],
    ['📔 Journal entries', String(Object.entries(s.journal).filter(([d, j]) => inR(d) && j.text?.trim()).length)],
    ['👗 Outfits logged', String(s.ootdLog.filter((o) => inR(o.date)).length)],
    ['💪 Workouts', String(keys.filter((k) => k.startsWith('workout:') && inR(kd(k))).length)],
    ['🏆 Trophies', String((s.trophies ?? []).filter((t) => inR(t.date)).length)],
    ['📸 Photos', String(s.photos.filter((p) => inR(p.date) && p.photoId).length)],
    ['💸 Spent', exp ? `$${Math.round(exp).toLocaleString()}` : '0'],
    ['💵 Came in', inc ? `$${Math.round(inc).toLocaleString()}` : '0'],
  ];
  const out = list.filter(([, v]) => v !== '0');
  if (topColor) { const c = s.dayColors.find((x) => x.id === topColor[0]); if (c) out.push(['🎨 Most common colour', `${c.meaning} (${topColor[1]} days)`]); }
  if (rated) out.push(['⭐ Highest rated', `${rated.t} (${rated.r}/5)`]);
  return out;
}

function Lines({ text, onGoal, onHabit, onTodo }: { text: string; onGoal?: (t: string) => void; onHabit?: (t: string) => void; onTodo?: (t: string) => void }) {
  const lines = text.split('\n').map((x) => x.trim()).filter(Boolean);
  if (!lines.length || (!onGoal && !onHabit && !onTodo)) return null;
  return <div className="mt-1 space-y-1">{lines.map((l) => (
    <div key={l} className="flex items-center gap-1.5 text-xs"><span className="flex-1 truncate">• {l}</span>
      {onGoal && <button type="button" onClick={() => onGoal(l)} className="rounded-full border border-accent text-accent px-2 min-h-7 font-bold">→ goal</button>}
      {onHabit && <button type="button" onClick={() => onHabit(l)} className="rounded-full border border-accent text-accent px-2 min-h-7 font-bold">→ habit</button>}
      {onTodo && <button type="button" onClick={() => onTodo(l)} className="rounded-full border border-accent text-accent px-2 min-h-7 font-bold">→ to-do</button>}
    </div>))}</div>;
}

function PeriodPage({ kind }: { kind: 'month' | 'year' }) {
  const s = useApp(); const now = new Date();
  const [key, setKey] = useState(kind === 'month' ? monthKey(now) : String(now.getFullYear() + (now.getMonth() === 11 ? 1 : 0)));
  const [tab, setTab] = useState<'plan' | 'recap'>('plan');
  const p = getPeriod(s, key, kind);
  const from = kind === 'month' ? `${key}-01` : `${key}-01-01`;
  const to = kind === 'month' ? dateKey(+new Date(Number(key.slice(0, 4)), Number(key.slice(5)), 0)) : `${key}-12-31`;
  const st = useMemo(() => stats(s, from, to), [s, from, to]);
  const sections = kind === 'month' ? MONTH_SECTIONS : YEAR_SECTIONS;
  const setSec = (k: string, v: string) => setPeriod(key, kind, (x) => { x.sections[k] = v; });
  const goalFrom = (t: string) => { saveGoal({ title: t, timeframe: kind, targetDate: to, startDate: from, type: 'open' }); toast(`🎯 “${t}” added to goals`, 'good'); };
  const prefill = {
    dates: s.events.filter((e) => e.schedule.rec.kind === 'none' && e.schedule.start >= from && e.schedule.start <= to).sort((a, b) => a.schedule.start.localeCompare(b.schedule.start)).slice(0, 12),
    bills: s.bills.filter((b) => b.active).reduce((a, b) => a + b.amount, 0),
    goals: (s.goals ?? []).filter((g) => g.status === 'active'),
    habits: s.habits.filter((h) => !h.archived),
    wish: s.wishlist.filter((w) => !w.bought).slice(0, 5),
    birthdays: s.pets.filter((x) => x.birthday && (kind === 'year' || x.birthday.slice(5, 7) === key.slice(5, 7))),
  };
  return (
    <div>
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous" onClick={() => setKey(kind === 'month' ? shiftMonth(key, -1) : String(Number(key) - 1))} className="h-11 w-11 grid place-items-center rounded-full border-2 border-line">‹</button>
        <h2 className="text-2xl text-center"><span className="serif-italic">{kind === 'month' ? monthName(key) : key}</span></h2>
        <button type="button" aria-label="Next" onClick={() => setKey(kind === 'month' ? shiftMonth(key, 1) : String(Number(key) + 1))} className="h-11 w-11 grid place-items-center rounded-full border-2 border-line">›</button>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-3">{(['plan', 'recap'] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cx('rounded-xl border-2 min-h-11 font-bold', tab === t ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{t === 'plan' ? (kind === 'month' ? 'Monthly reset' : 'New year plan') : 'Recap'}</button>)}</div>

      {tab === 'plan' ? (<>
        <Card className="mt-3 !bg-surface2">
          <div className="text-xs font-bold uppercase text-muted">Already in Neurotica</div>
          {prefill.dates.length > 0 && <div className="text-sm mt-1"><b>Dates:</b> {prefill.dates.map((e) => `${e.schedule.start.slice(5)} ${e.title}`).join(' · ')}</div>}
          {prefill.birthdays.length > 0 && <div className="text-sm mt-1"><b>Birthdays:</b> {prefill.birthdays.map((x) => `${x.name} ${x.birthday!.slice(5)}`).join(' · ')}</div>}
          {prefill.bills > 0 && <div className="text-sm mt-1"><b>Regular bills:</b> about ${Math.round(prefill.bills).toLocaleString()} a month</div>}
          {prefill.goals.length > 0 && <div className="text-sm mt-1"><b>Active goals:</b> {prefill.goals.map((g) => `${g.icon} ${g.title}`).join(' · ')}</div>}
          {prefill.habits.length > 0 && <div className="text-sm mt-1"><b>Continuing habits:</b> {prefill.habits.map((h) => `${h.icon} ${h.name}`).join(' · ')}</div>}
          {prefill.wish.length > 0 && <div className="text-sm mt-1"><b>Wishlist:</b> {prefill.wish.map((w) => w.name).join(' · ')}</div>}
          {!prefill.dates.length && !prefill.goals.length && !prefill.habits.length && !prefill.bills && <p className="text-sm text-muted mt-1">Nothing yet. That’s fine, start fresh below.</p>}
        </Card>
        <p className="text-xs text-muted mt-2">Fill in only what helps. Skip the rest.</p>
        {sections.map(([k, label, hint]) => (
          <div key={k} className="mt-3">
            <label className="text-sm font-bold">{label}<textarea rows={['word', 'affirmation', 'theme', 'reward', 'challenge'].includes(k) ? 1 : 2} value={p.sections[k] ?? ''} onChange={(e) => setSec(k, e.target.value)} placeholder={hint} className="w-full mt-1 font-normal" /></label>
            {(k === 'goals' || k === 'priorities' || k === 'resolutions' || k === 'start' || k === 'finish' || k === 'strive') && <Lines text={p.sections[k] ?? ''} onGoal={goalFrom} />}
            {k === 'habitsNew' && <Lines text={p.sections[k] ?? ''} onHabit={(t) => { C.createHabit({ name: t }); toast(`🌱 “${t}” planted`, 'good'); }} />}
            {(k === 'experiences' || k === 'bucket') && <Lines text={p.sections[k] ?? ''} onTodo={(t) => { C.createTask({ title: t }); toast('Added to your to-dos', 'good'); }} onGoal={goalFrom} />}
          </div>
        ))}
        <Section title={`Letter to end-of-${kind} me`}>
          <textarea rows={4} value={p.letter ?? ''} onChange={(e) => setPeriod(key, kind, (x) => { x.letter = e.target.value; })} placeholder="Dear me…" className="w-full" aria-label="Letter" />
          <p className="text-xs text-muted mt-1">It’ll be waiting for you in the recap.</p>
        </Section>
      </>) : (<>
        {p.letter && <Card className="mt-3 !bg-accent/10"><div className="text-xs font-bold uppercase text-muted">Your letter from the start</div><p className="mt-1 whitespace-pre-line italic">{p.letter}</p></Card>}
        <Section title="By the numbers">
          {st.length ? <Card className="!p-2">{st.map(([l, v]) => <div key={l} className="flex justify-between py-1 px-1 text-sm border-b border-line last:border-0"><span>{l}</span><b>{v}</b></div>)}</Card> : <p className="text-sm text-muted">Nothing logged in this {kind} yet.</p>}
          <p className="text-xs text-muted mt-1">Only things you logged show up. No data isn’t counted as zero.</p>
        </Section>
        <Memories s={s} from={from} to={to} />
        <Section title="Reflection">
          {RECAP_Q.map((q, i) => (
            <label key={q} className="block text-sm font-bold mt-2">{q}<textarea rows={1} value={p.recap?.find((x) => x.q === q)?.a ?? ''} onChange={(e) => setPeriod(key, kind, (x) => { const r = [...(x.recap ?? [])]; const j = r.findIndex((y) => y.q === q); if (j >= 0) r[j] = { q, a: e.target.value }; else r.push({ q, a: e.target.value }); x.recap = r; })} className="w-full mt-1 font-normal" aria-label={q} data-i={i} /></label>
          ))}
          <Button block variant="primary" className="mt-3" onClick={() => { setPeriod(key, kind, (x) => { x.recapDoneAt = Date.now(); }); toast('Recap saved to your archive 📔', 'good'); }}>{p.recapDoneAt ? 'Update recap' : 'Save recap'}</Button>
          <p className="text-xs text-muted mt-1">Or ask the assistant for a “{kind === 'month' ? 'monthly' : 'yearly'} reflection” to answer these by chatting.</p>
        </Section>
      </>)}
    </div>
  );
}

function Memories({ s, from, to }: { s: AppState; from: string; to: string }) {
  const ph = s.photos.filter((p) => p.photoId && p.date >= from && p.date <= to).slice(-6);
  if (!ph.length) return null;
  return <Section title="Moments"><div className="grid grid-cols-3 gap-1.5">{ph.map((p) => <Thumb key={p.id} id={p.photoId} />)}</div></Section>;
}
function Thumb({ id }: { id: string }) { const src = usePhoto(id); return src ? <img src={src} alt="" className="aspect-square object-cover rounded-xl" /> : <div className="aspect-square rounded-xl bg-surface2" />; }

export const MonthTracker = () => <PeriodPage kind="month" />;
export const YearTracker = () => <PeriodPage kind="year" />;
