// Kill Time dashboard: "What do you have time for?"
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KillTime, KtDevice, KtWhere, Task } from '../core/types';
import { act, getState, now as clock, toast, useApp } from '../store/store';
import * as A from '../core/actions';
import { dateKey, MIN } from '../core/time';
import { Button, Card, Empty, Field, NumberInput, Section, Sheet, Toggle, cx } from '../ui/kit';
import { AREA_ICON, SETUP_JOBS, areaStatus, setSetupState, setupFirst, setupJobs, setupScore, setupShowCount, statusOf, withLevel, type SetupJob } from '../core/setup';
import { readPrefs } from '../personal';
import { KT_PRESETS, KT_STARTERS, addKillTimeTask, dismiss, ktTasks, logProgress, markSuggested, progressText, recommend, setKillTime, type KtContext } from '../core/killtime';

const chip = (on: boolean) => cx('rounded-full border-2 px-3 min-h-9 text-sm font-semibold whitespace-nowrap', on ? 'border-accent bg-accent text-accentInk' : 'border-line bg-surface');
const TIMES: [string, number | undefined][] = [['2 min', 2], ['5 min', 5], ['10 min', 10], ['15 min', 15], ['30 min', 30], ['An hour', 60]];
const FILTERS: { id: string; label: string; apply: (c: KtContext) => KtContext }[] = [
  { id: 'phone', label: '📱 On my phone', apply: (c) => ({ ...c, device: 'phone' }) },
  { id: 'train', label: '🚆 On the train', apply: (c) => ({ ...c, where: 'commute', travel: 'transit', device: 'phone' }) },
  { id: 'offline', label: '📴 Offline', apply: (c) => ({ ...c, offline: true }) },
  { id: 'sit', label: '🪑 Sitting down', apply: (c) => ({ ...c, sitting: true }) },
  { id: 'low', label: '🪫 Low energy', apply: (c) => ({ ...c, energy: 1 }) },
  { id: 'productive', label: '✅ Productive', apply: (c) => ({ ...c, want: 'productive' }) },
  { id: 'fun', label: '🎉 Fun', apply: (c) => ({ ...c, want: 'fun' }) },
  { id: 'mindless', label: '🫠 Mindless', apply: (c) => ({ ...c, want: 'mindless' }) },
  { id: 'continue', label: '↩️ Continue where I left off', apply: (c) => ({ ...c, want: 'continue' }) },
];
const NET: Record<string, string> = { required: 'Needs internet', optional: 'Internet optional', offline: 'Works offline', wifi: 'Wi-Fi preferred' };
const ENERGY = ['', 'Very low energy', 'Low energy', 'Some energy', 'High energy'];

export function KillTimeTracker({ param }: { param?: string }) {
  const s = useApp();
  const today = dateKey(clock());
  const commute = param?.startsWith('commute:') ? Number(param.slice(8)) : undefined;
  const [mins, setMins] = useState<number | undefined>(commute);
  const [filters, setFilters] = useState<string[]>(commute ? ['train'] : []);
  const [exclude, setExclude] = useState<string[]>([]);
  const [active, setActive] = useState<Task | null>(null);
  const [edit, setEdit] = useState<Task | null>(null);
  const [adding, setAdding] = useState<string | false>(param?.startsWith('add:') ? decodeURIComponent(param.slice(4)) : false);
  const ctx = useMemo(() => filters.reduce((c, f) => FILTERS.find((x) => x.id === f)!.apply(c), { minutes: mins, exclude } as KtContext), [mins, filters, exclude]);
  const picks = useMemo(() => recommend(s, ctx, today, clock()), [s, ctx, today]);
  const all = ktTasks(s);
  const shown = picks.slice(0, 5);
  const seen = useRef('');
  useEffect(() => { const k = shown.map((p) => p.task.id).join(); if (k && k !== seen.current) { seen.current = k; act((st) => markSuggested(st, shown.map((p) => p.task.id), clock())); } }, [shown]);
  const pickForMe = () => { const p = picks[0]; if (!p) return toast('Nothing fits those filters. Loosen them, or rest. Rest counts.', 'info'); setActive(p.task); };
  return (
    <div>
      {commute != null && <Card className="mb-3"><p className="text-sm">You’ve got about {commute} minutes on the way. Here are things you can do as a passenger. No pressure: chilling is a fine choice too.</p></Card>}
      <Section title="What do you have time for?">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {TIMES.map(([l, m]) => <button key={l} type="button" onClick={() => setMins(mins === m ? undefined : m)} className={chip(mins === m)}>{l}</button>)}
          <button type="button" onClick={pickForMe} className={chip(false)}>🎲 Pick for me</button>
        </div>
        <div className="flex gap-1.5 flex-wrap mt-2">{FILTERS.map((f) => <button key={f.id} type="button" onClick={() => setFilters(filters.includes(f.id) ? filters.filter((x) => x !== f.id) : [...filters, f.id])} className={chip(filters.includes(f.id))}>{f.label}</button>)}</div>
      </Section>
      {(setupFirst(s) || param === 'setup') && <MakeItYours mins={mins} ctx={ctx} openAll={param === 'setup'} />}
      <Section title={all.length ? 'Ideas for right now' : 'Your Kill Time list'}>
        {shown.length ? (
          <div className="space-y-2">{shown.map((p) => <KtCard key={p.task.id} t={p.task} why={p.why} onStart={() => setActive(p.task)} onEdit={() => setEdit(p.task)} onNext={() => setExclude([...exclude, p.task.id])} />)}</div>
        ) : all.length ? <Empty icon="🌙" title="Nothing fits right now" body="Try fewer filters. Or don’t do anything: rest is a valid choice." />
          : <Empty icon="⏳" title="Nothing saved for spare moments yet" body="Add things you’d like to chip away at when you’re waiting, commuting or bored. No deadlines, no pressure." />}
        {picks.length > 5 && <button type="button" onClick={() => setExclude([...exclude, ...shown.map((p) => p.task.id)])} className="text-sm underline text-muted mt-2">Show me different ones</button>}
        {exclude.length > 0 && <button type="button" onClick={() => setExclude([])} className="text-sm underline text-muted mt-2 ml-3">Start over</button>}
      </Section>
      {!setupFirst(s) && param !== 'setup' && <MakeItYours mins={mins} ctx={ctx} />}
      <Section title="Add ideas">
        <Button block onClick={() => setAdding('')}>Add my own</Button>
        {KT_STARTERS.map((g) => (
          <details key={g.category} className="mt-2 rounded-2xl border-2 border-line bg-surface px-3 py-2">
            <summary className="font-bold cursor-pointer">{g.icon} {g.category}</summary>
            <div className="flex flex-wrap gap-1.5 mt-2">{g.items.map(([title, kt]) => { const have = s.tasks.some((t) => t.title === title && t.kt?.on && !t.kt.removed); return <button key={title} type="button" disabled={have} onClick={() => { act((st) => { addKillTimeTask(st, title, { ...structuredClone(kt), category: g.category }); }); toast(`Added “${title}”`, 'good'); }} className={cx(chip(false), have && 'opacity-50')}>{have ? '✓' : '+'} {title}</button>; })}</div>
          </details>
        ))}
        <p className="text-xs text-muted mt-2">Any to-do can join Kill Time from its editor (“Whenever I’m free”), without making a copy.</p>
      </Section>
      <Section title="Settings">
        <Card><Toggle checked={s.settings.killTimeSuggest !== false} onChange={(v) => act(A.updateSettings, { killTimeSuggest: v })} label="Suggest ideas on its own" hint="E.g. when you set off on a train or bus ride. Never while driving, cycling or walking. Declining never counts against you." />
          <Toggle checked={!s.settings.setupOff} onChange={(v) => act((st) => { st.settings.setupOff = !v; })} label="“Make Neurotica yours” setup ideas" hint="Small optional setup jobs. Never required, never overdue." /></Card>
      </Section>
      {active && <WorkSheet t={s.tasks.find((x) => x.id === active.id) ?? active} onClose={() => setActive(null)} />}
      {edit && <KtEditor t={edit} onClose={() => setEdit(null)} />}
      {adding !== false && <AddSheet initial={adding} onClose={() => setAdding(false)} />}
    </div>
  );
}

function KtCard({ t, why, onStart, onEdit, onNext }: { t: Task; why: string[]; onStart: () => void; onEdit: () => void; onNext: () => void }) {
  const k = t.kt!;
  const today = dateKey(clock());
  const [more, setMore] = useState(false);
  const meta = [k.minutes ? `${k.minutes} min${k.portions ? ' bits' : ''}` : 'Flexible', k.category, k.device?.filter((d) => d !== 'any').join('/') || 'Any device', k.net ? NET[k.net] : '', k.energy ? ENERGY[k.energy] : ''].filter(Boolean);
  const pr = progressText(k);
  return (
    <Card>
      <div className="font-bold">{t.title}</div>
      <div className="text-xs text-muted">{meta.join(' · ')}</div>
      {pr && <div className="text-xs font-semibold mt-0.5">{pr}{k.progress?.last ? ` · last ${new Date(k.progress.last).toLocaleDateString()}` : ''}</div>}
      {why.length > 0 && <div className="text-[11px] text-muted mt-0.5">Why: {why.join(', ')}</div>}
      <div className="flex flex-wrap gap-1.5 mt-2">
        <Button size="sm" variant="primary" onClick={onStart}>{k.progress?.sessions ? 'Continue' : 'Start'}</Button>
        <Button size="sm" onClick={() => { act(A.toggleKey, `task:${t.id}@once`, true); toast('Done ✨', 'good'); }}>Complete</Button>
        <Button size="sm" onClick={onNext}>Something else</Button>
        <Button size="sm" onClick={() => setMore(!more)}>More</Button>
      </div>
      {more && <div className="flex flex-wrap gap-1.5 mt-2">
        <Button size="sm" onClick={() => act((st) => dismiss(st, t.id, 'today', today, clock()))}>Not today</Button>
        <Button size="sm" onClick={() => act((st) => dismiss(st, t.id, 'less', today, clock()))}>Suggest less often</Button>
        <Button size="sm" onClick={() => act((st) => dismiss(st, t.id, 'remove', today, clock()))}>Remove from Kill Time</Button>
        <Button size="sm" onClick={onEdit}>Edit</Button>
      </div>}
    </Card>
  );
}

/** Work on it: a set amount of time, then log what you got done. */
function WorkSheet({ t, onClose }: { t: Task; onClose: () => void }) {
  const [len, setLen] = useState<number | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [nowT, setNowT] = useState(clock());
  const [units, setUnits] = useState<number | undefined>();
  useEffect(() => { if (!start) return; const i = setInterval(() => setNowT(clock()), 1000); return () => clearInterval(i); }, [start]);
  const k = t.kt!;
  const elapsed = start ? Math.floor((nowT - start) / 1000) : 0;
  const left = len && start ? Math.max(0, len * 60 - elapsed) : null;
  const mm = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const log = (finish: boolean) => {
    const minutes = start ? Math.max(1, Math.round(elapsed / 60)) : undefined;
    act((st) => { logProgress(st, t.id, { units, minutes }, clock()); if (finish) st.completions[`task:${t.id}@once`] = { at: clock() }; });
    toast(finish ? 'Finished! ✨' : 'Progress saved. Pick it up any time.', 'good'); onClose();
  };
  return (
    <Sheet open onClose={onClose} title={t.title}>
      {progressText(k) && <p className="text-sm text-muted mb-2">So far: {progressText(k)}</p>}
      {!start ? (
        <div className="flex flex-wrap gap-1.5">{[5, 10, 15, 25].map((m) => <button key={m} type="button" onClick={() => { setLen(m); setStart(clock()); }} className={chip(false)}>Work for {m} min</button>)}<button type="button" onClick={() => { setLen(null); setStart(clock()); }} className={chip(false)}>⏱ Just start a timer</button></div>
      ) : (
        <div className="text-center my-3"><div className="text-5xl font-semibold tabular-nums">{left != null ? mm(left) : mm(elapsed)}</div><p className="text-sm text-muted">{left === 0 ? 'Time’s up! Stop here or keep going.' : left != null ? 'left' : 'so far'}</p></div>
      )}
      <Field group label={k.progress?.unit === 'items' ? `How many ${k.progress.label ?? 'done'}? (optional)` : 'Anything to count? (optional)'}><NumberInput value={units} onChange={setUnits} /></Field>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Button onClick={() => log(false)}>Save progress</Button>
        <Button variant="primary" onClick={() => log(true)}>Mark finished</Button>
      </div>
      <Button block variant="ghost" className="mt-2" onClick={onClose}>Continue later</Button>
    </Sheet>
  );
}

/** The optional attributes, folded into presets + a few chip rows. */
export function KtFields({ kt, set }: { kt: KillTime; set: (k: KillTime) => void }) {
  const tog = <T extends string>(list: T[] | undefined, v: T) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">{KT_PRESETS.map((p) => <button key={p.label} type="button" onClick={() => set({ ...kt, ...p.kt })} className={chip(false)}>{p.label}</button>)}</div>
      <Field group label="One sitting takes about"><div className="flex flex-wrap gap-1.5">{[2, 5, 10, 15, 30, 60].map((m) => <button key={m} type="button" onClick={() => set({ ...kt, minutes: m })} className={chip(kt.minutes === m)}>{m < 60 ? `${m} min` : '1 hour'}</button>)}<button type="button" onClick={() => set({ ...kt, minutes: undefined })} className={chip(kt.minutes == null)}>Flexible</button></div>
        <label className="flex items-center gap-2 text-sm mt-2"><input type="checkbox" checked={!!kt.portions} onChange={(e) => set({ ...kt, portions: e.target.checked, completion: e.target.checked ? 'incremental' : kt.completion })} /> Can be done a bit at a time</label></Field>
      <details><summary className="text-sm font-semibold cursor-pointer">More details (device, internet, energy…)</summary>
        <div className="space-y-3 mt-2">
          <Field group label="Device"><div className="flex flex-wrap gap-1.5">{(['phone', 'tablet', 'laptop', 'desktop', 'none', 'any'] as KtDevice[]).map((d) => <button key={d} type="button" onClick={() => set({ ...kt, device: tog(kt.device, d) })} className={chip(!!kt.device?.includes(d))}>{d === 'none' ? 'No device' : d === 'any' ? 'Any' : d}</button>)}</div></Field>
          <Field group label="Where"><div className="flex flex-wrap gap-1.5">{(['anywhere', 'home', 'outside', 'commute', 'waiting', 'work', 'school'] as KtWhere[]).map((w) => <button key={w} type="button" onClick={() => set({ ...kt, where: tog(kt.where, w) })} className={chip(!!kt.where?.includes(w))}>{w === 'waiting' ? 'Waiting room' : w}</button>)}</div></Field>
          <Field group label="Internet"><div className="flex flex-wrap gap-1.5">{Object.entries(NET).map(([v, l]) => <button key={v} type="button" onClick={() => set({ ...kt, net: kt.net === v ? undefined : (v as never) })} className={chip(kt.net === v)}>{l}</button>)}</div></Field>
          <Field group label="Energy it takes"><div className="flex flex-wrap gap-1.5">{[1, 2, 3, 4].map((n) => <button key={n} type="button" onClick={() => set({ ...kt, energy: n as never })} className={chip(kt.energy === n)}>{['Very low', 'Low', 'Moderate', 'High'][n - 1]}</button>)}</div></Field>
          <Field group label="Attention"><div className="flex flex-wrap gap-1.5">{[1, 2, 3, 4].map((n) => <button key={n} type="button" onClick={() => set({ ...kt, attention: n as never })} className={chip(kt.attention === n)}>{['Minimal', 'Casual', 'Focused', 'Uninterrupted'][n - 1]}</button>)}</div></Field>
          <Field group label="Body"><div className="flex flex-wrap gap-1.5">{([['sit', 'Sitting'], ['stand', 'Standing'], ['move', 'Moving'], ['special', 'Special place']] as const).map(([v, l]) => <button key={v} type="button" onClick={() => set({ ...kt, body: tog(kt.body, v) })} className={chip(!!kt.body?.includes(v))}>{l}</button>)}</div></Field>
          <Field group label="Privacy"><div className="flex flex-wrap gap-1.5">{([['public', 'Fine in public'], ['private', 'Needs privacy'], ['headphones', 'Headphones']] as const).map(([v, l]) => <button key={v} type="button" onClick={() => set({ ...kt, privacy: tog(kt.privacy, v) })} className={chip(!!kt.privacy?.includes(v))}>{l}</button>)}</div></Field>
          <Field group label="Kind"><div className="flex flex-wrap gap-1.5">{([['once', 'One-time'], ['incremental', 'Bit by bit'], ['ongoing', 'Ongoing'], ['recurring', 'Recurring'], ['open', 'Open-ended']] as const).map(([v, l]) => <button key={v} type="button" onClick={() => set({ ...kt, completion: v })} className={chip(kt.completion === v)}>{l}</button>)}</div></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!kt.fun} onChange={(e) => set({ ...kt, fun: e.target.checked })} /> It’s fun (not a chore)</label>
          <Field group label="Track progress by"><div className="flex flex-wrap gap-1.5">{([['items', 'Count'], ['percent', '%'], ['time', 'Time'], ['sessions', 'Sessions'], ['open', 'Nothing']] as const).map(([v, l]) => <button key={v} type="button" onClick={() => set({ ...kt, progress: { done: 0, sessions: 0, minutes: 0, ...kt.progress, unit: v } })} className={chip(kt.progress?.unit === v)}>{l}</button>)}</div>
            {kt.progress?.unit === 'items' && <div className="grid grid-cols-2 gap-2 mt-2"><input placeholder="What (e.g. photos)" value={kt.progress.label ?? ''} onChange={(e) => set({ ...kt, progress: { ...kt.progress!, label: e.target.value } })} /><NumberInput value={kt.progress.total} onChange={(n) => set({ ...kt, progress: { ...kt.progress!, total: n || undefined } })} prefix="of" /></div>}</Field>
        </div>
      </details>
    </div>
  );
}

function KtEditor({ t, onClose }: { t: Task; onClose: () => void }) {
  const [kt, setKt] = useState<KillTime>(t.kt ?? { on: true });
  return (
    <Sheet open onClose={onClose} title={t.title}>
      <KtFields kt={kt} set={setKt} />
      <Button block variant="primary" className="mt-3" onClick={() => { act((st) => setKillTime(st, t.id, true, kt)); onClose(); }}>Save</Button>
    </Sheet>
  );
}

function AddSheet({ onClose, initial = '' }: { onClose: () => void; initial?: string }) {
  const [title, setTitle] = useState(initial);
  const [kt, setKt] = useState<KillTime>({ on: true, minutes: 10 });
  const existing = getState().tasks.filter((t) => !t.kt?.on && !getState().completions[`task:${t.id}@once`]).slice(0, 30);
  return (
    <Sheet open onClose={onClose} title="Add to Kill Time">
      <Field label="What is it?"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. organise my playlists" /></Field>
      <KtFields kt={kt} set={setKt} />
      <Button block variant="primary" className="mt-3" onClick={() => { if (!title.trim()) return toast('Give it a name.', 'warn'); act((st) => { addKillTimeTask(st, title.trim(), kt); }); toast('Saved for your spare moments', 'good'); onClose(); }}>Save</Button>
      {existing.length > 0 && <details className="mt-3"><summary className="text-sm font-semibold cursor-pointer">Or add one of your to-dos (no copy)</summary><div className="flex flex-wrap gap-1.5 mt-2">{existing.map((t) => <button key={t.id} type="button" onClick={() => { act((st) => setKillTime(st, t.id, true, { minutes: t.estMin ?? 10 })); toast(`“${t.title}” is now in Kill Time`, 'good'); }} className={chip(false)}>+ {t.title}</button>)}</div></details>}
    </Sheet>
  );
}
void MIN;

/** Small optional setup jobs, worked out from what's switched on and what's still empty. */
function MakeItYours({ mins, ctx, openAll }: { mins?: number; ctx: KtContext; openAll?: boolean }) {
  const s0 = useApp();
  const s = withLevel(s0, Number(readPrefs().defaultDetailLevel ?? 3));
  const today = dateKey(clock());
  const [all, setAll] = useState(!!openAll);
  if (s.settings.setupOff) return null;
  const jobs = setupJobs(s, { minutes: mins, offline: ctx.offline, home: ctx.where === 'commute' || ctx.where === 'waiting' ? false : undefined, energy: ctx.energy === 1 ? 1 : undefined }, today);
  const sc = setupScore(s, today);
  const n = setupShowCount(s);
  const shown = all ? jobs : jobs.slice(0, n);
  const run = (j: SetupJob) => { act((st) => setSetupState(st, j.id, { last: clock() })); if ('open' in j.go) act(A.go, { view: 'tracker', cat: j.go.open[0] as never, tracker: j.go.open[1] }); else { void import('../assistant/engine').then((E) => E.send(j.go && 'say' in j.go ? j.go.say : '')); window.dispatchEvent(new Event('neurotica:open-assistant')); } };
  const later = (id: string) => act((st) => setSetupState(st, id, { status: 'later', until: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) }));
  return (
    <Section title="✨ Make Neurotica yours">
      <p className="text-sm text-muted">Set things up a little at a time, whenever you have a moment. The app works fine as it is.</p>
      {sc.of > 0 && <div className="mt-2 flex items-center gap-2"><div className="h-2 flex-1 rounded-full bg-surface2 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${Math.round((sc.done / sc.of) * 100)}%` }} /></div><span className="text-xs font-bold tabular-nums">{sc.done}/{sc.of} basics</span></div>}
      <div className="space-y-2 mt-2">
        {shown.map((j) => { const p = j.progress?.(s); const last = s.settings.setupState?.[j.id]?.last; return (
          <Card key={j.id}>
            <div className="flex items-start gap-3">
              <span className="text-2xl" aria-hidden>{j.icon}</span>
              <div className="flex-1 min-w-0">
                <div className="font-bold">{j.title}</div>
                <div className="text-xs text-muted">{j.area} · about {j.minutes} min{j.home ? ' · at home' : ''}{j.net ? ' · needs internet' : ' · works offline'}{p ? ` · ${p.done} of ${p.of}` : ''}{last ? ` · last ${new Date(last).toLocaleDateString()}` : ''}</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <Button size="sm" variant="primary" onClick={() => run(j)}>{(p && p.done) || last ? 'Continue' : 'Do it'}</Button>
              <Button size="sm" onClick={() => later(j.id)}>Maybe later</Button>
              {j.kind === 'collection' && <Button size="sm" onClick={() => act((st) => setSetupState(st, j.id, { status: 'satisfied' }))}>I’m happy with this</Button>}
              <Button size="sm" onClick={() => act((st) => setSetupState(st, j.id, { status: 'na' }))}>Not for me</Button>
            </div>
          </Card>
        ); })}
        {!jobs.length && <p className="text-sm text-muted">{mins != null ? 'Nothing in setup fits that. Try a longer slot.' : 'All set up for now ✨ New ideas show up when you switch on more parts of the app.'}</p>}
        {jobs.length > n && <button type="button" onClick={() => setAll(!all)} className="text-sm underline text-muted">{all ? 'Show fewer' : `Show all ${jobs.length}`}</button>}
      </div>
      {!s.settings.setupOverviewOff && <SetupOverview open={openAll} />}
      <div className="flex flex-wrap gap-3 mt-2 text-xs">
        <button type="button" className="underline text-muted" onClick={() => act((st) => { st.settings.setupOverviewOff = !st.settings.setupOverviewOff; })}>{s.settings.setupOverviewOff ? 'Show the overview' : 'Hide the overview'}</button>
        <button type="button" className="underline text-muted" onClick={() => act((st) => { st.settings.setupState = Object.fromEntries(Object.entries(st.settings.setupState ?? {}).map(([k, v]) => [k, { last: v.last }])); st.settings.setupHidden = []; st.settings.setupAreasOff = []; })}>Bring back everything I hid</button>
        <button type="button" className="underline text-muted" onClick={() => act((st) => { st.settings.setupOff = true; })}>Turn setup suggestions off</button>
      </div>
    </Section>
  );
}

/** By area: what's ready, partly set up, or turned off. Expand for the jobs. */
function SetupOverview({ open }: { open?: boolean }) {
  const s0 = useApp();
  const s = withLevel(s0, Number(readPrefs().defaultDetailLevel ?? 3));
  const today = dateKey(clock());
  const areas = [...new Set(SETUP_JOBS.filter((j) => j.relevant(s)).map((j) => j.area))];
  const LABEL: Record<string, string> = { 'not-started': 'To do', 'in-progress': 'Started', completed: 'Done', later: 'Later', dismissed: 'Hidden', na: 'Not for me', satisfied: 'Happy with it' };
  return (
    <details open={open} className="mt-3 rounded-2xl border-2 border-line bg-surface px-3 py-2">
      <summary className="font-bold cursor-pointer">Setup overview</summary>
      <div className="mt-2 space-y-2">{areas.map((a) => (
        <details key={a} className="rounded-xl bg-surface2 px-2 py-1.5">
          <summary className="cursor-pointer text-sm flex items-center gap-2"><span>{AREA_ICON[a]}</span><span className="flex-1 font-semibold">{a}</span><span className="text-xs text-muted">{areaStatus(s, a, today)}</span></summary>
          <ul className="mt-1.5 space-y-1">{SETUP_JOBS.filter((j) => j.area === a && j.relevant(s) && (j.minLevel ?? 1) <= Number(readPrefs().defaultDetailLevel ?? 3)).map((j) => { const st = statusOf(s, j, today); return (
            <li key={j.id} className="flex items-center gap-2 text-sm"><span className="flex-1">{j.title}</span><span className="text-xs text-muted">{LABEL[st]}</span>{['later', 'dismissed', 'na', 'satisfied'].includes(st) && <button type="button" className="text-xs underline" onClick={() => act((x) => setSetupState(x, j.id, { status: undefined }))}>Undo</button>}</li>
          ); })}</ul>
          <button type="button" className="text-xs underline text-muted mt-1" onClick={() => act((x) => { const off = x.settings.setupAreasOff ?? []; x.settings.setupAreasOff = off.includes(a) ? off.filter((y) => y !== a) : [...off, a]; })}>{(s.settings.setupAreasOff ?? []).includes(a) ? 'Show suggestions for this again' : 'Never suggest this area'}</button>
        </details>
      ))}</div>
    </details>
  );
}
