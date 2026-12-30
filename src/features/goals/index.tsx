// Goals & Trophy case screens. Simple cards for now; the corkboard and the
// trophy cabinet artwork can replace these later without touching the data.
import { useEffect, useState } from 'react';
import type { AppState, Goal, Trophy } from '../../core/types';
import { act, toast, useApp } from '../../store/store';
import { dateKey } from '../../core/time';
import { uid } from '../../core/ids';
import { savePhoto, usePhoto } from '../../services/photos';
import { Button, Card, Section, Sheet, cx } from '../../ui/kit';
import { CATEGORIES, SOURCES, STATUSES, TIMEFRAMES, accomplish, addProgress, changeTarget, childrenOf, progressOf, reachedGoals, saveGoal, saveTrophy, updateGoal } from './model';

function Bar({ pct, over }: { pct: number; over?: boolean }) {
  return <div className="h-2.5 rounded-full bg-surface2 overflow-hidden" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}><div className={cx('h-full rounded-full', over ? 'bg-bad' : 'bg-accent')} style={{ width: `${Math.round(pct * 100)}%` }} /></div>;
}

/** Watches linked progress and celebrates goals that hit their target. Mounted once. */
export function GoalWatcher() {
  const s = useApp();
  useEffect(() => {
    for (const g of reachedGoals(s)) {
      const t = accomplish(g.id, true);
      act((st: AppState) => { st.inbox.unshift({ id: uid('ib'), at: Date.now(), kind: 'info', title: `🏆 Goal reached: ${g.title}`, body: 'It’s in your trophy case. Tap to celebrate.', read: false, route: { view: 'tracker', cat: 'planning', tracker: 'trophies' } } as never); });
      toast(`🏆 You reached “${g.title}”!`, 'good');
      void t;
    }
  }, [s.books, s.movies, s.completions, s.water, s.journal, s.savingsTx, s.ootdLog, s.food, s.events, s.goals]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function GoalsTracker() {
  const s = useApp(); const goals = s.goals ?? [];
  const [open, setOpen] = useState<string | null>(null); const [cat, setCat] = useState(''); const [tf, setTf] = useState(''); const [showDone, setShowDone] = useState(false);
  const live = goals.filter((g) => !['done', 'archived', 'let-go'].includes(g.status) && (!cat || g.categories.includes(cat)) && (!tf || g.timeframe === tf) && !g.parentId);
  const finished = goals.filter((g) => ['done', 'archived', 'let-go'].includes(g.status));
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Goals</span></h2>
      <p className="text-muted text-sm mt-1">Things you’re working towards. Habits live in the window garden; finished goals go in your trophy case. Easiest way to add one: tell the assistant “I want to…”.</p>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All areas</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Timeframe" value={tf} onChange={(e) => setTf(e.target.value)}><option value="">Any time</option>{TIMEFRAMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>
      <Button block variant="primary" className="mt-3" onClick={() => { const g = saveGoal({ title: 'New goal', status: 'planning' }); setOpen(g.id); }}>+ New goal</Button>
      <div className="mt-3 space-y-2">
        {live.map((g) => { const p = progressOf(g, s); const kids = childrenOf(g, s); return (
          <button key={g.id} type="button" onClick={() => setOpen(g.id)} className="w-full text-left rounded-2xl border-2 border-line bg-surface p-3">
            <div className="flex items-center gap-2"><span className="text-2xl">{g.icon}</span><div className="flex-1 min-w-0"><div className="font-bold truncate">{g.title}</div><div className="text-xs text-muted">{STATUSES.find((x) => x[0] === g.status)?.[1]} · {g.timeframe === 'year' && g.targetDate && g.targetDate.slice(0, 4) > new Date().getFullYear().toString() ? g.targetDate.slice(0, 4) : TIMEFRAMES.find((x) => x[0] === g.timeframe)?.[1]}{g.targetDate ? ` · by ${new Date(`${g.targetDate}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}</div></div></div>
            {g.type !== 'open' && <div className="mt-2"><Bar pct={p.pct} over={(p as { over?: boolean }).over} /><div className="text-xs text-muted mt-1">{p.label}{g.source ? ' · counts automatically' : ''}{kids.length ? ` · ${kids.filter((k) => k.status === 'done').length}/${kids.length} smaller goals` : ''}</div></div>}
          </button>); })}
        {!live.length && <Card><p className="text-sm text-muted">No goals here yet. Try telling the assistant: “I want to read more” or “I want to get my driver’s licence this year”.</p></Card>}
      </div>
      {finished.length > 0 && <Section title={<button type="button" onClick={() => setShowDone(!showDone)}>{showDone ? '▾' : '▸'} Finished & let go ({finished.length})</button>}>
        {showDone && finished.map((g) => <button key={g.id} type="button" onClick={() => setOpen(g.id)} className="w-full text-left rounded-xl border-2 border-line px-3 py-2 mb-1 text-sm">{g.icon} {g.title} <span className="text-muted">· {STATUSES.find((x) => x[0] === g.status)?.[1]}{g.completedOn ? ` ${g.completedOn}` : ''}</span></button>)}
      </Section>}
      <GoalSheet id={open} onClose={() => setOpen(null)} onOpen={setOpen} />
    </div>
  );
}

function GoalSheet({ id, onClose, onOpen }: { id: string | null; onClose: () => void; onOpen: (id: string) => void }) {
  const s = useApp(); const g = s.goals?.find((x) => x.id === id);
  const [amt, setAmt] = useState(''); const [ms, setMs] = useState('');
  if (!g) return null;
  const set = (f: (x: Goal) => void) => updateGoal(g.id, f);
  const p = progressOf(g, s); const kids = childrenOf(g, s);
  return (
    <Sheet open onClose={onClose} title="Goal" wide>
      <div className="grid grid-cols-[3.5rem_1fr] gap-2"><input aria-label="Icon" value={g.icon} onChange={(e) => set((x) => { x.icon = e.target.value; })} className="text-center text-2xl" /><input aria-label="Goal" value={g.title} onChange={(e) => set((x) => { x.title = e.target.value; })} className="font-bold" /></div>
      {g.type !== 'open' && <div className="mt-3"><Bar pct={p.pct} over={(p as { over?: boolean }).over} /><div className="text-sm mt-1">{p.label}</div></div>}

      <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
        <label className="font-bold">Status<select value={g.status} onChange={(e) => set((x) => { x.status = e.target.value as Goal['status']; })}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="font-bold">When<select value={g.timeframe} onChange={(e) => set((x) => { x.timeframe = e.target.value as Goal['timeframe']; })}>{TIMEFRAMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="font-bold">Kind<select value={g.type} onChange={(e) => set((x) => { x.type = e.target.value as Goal['type']; })}>
          {([['number', 'Reach a number'], ['money', 'Save an amount'], ['frequency', 'Do it X times a week'], ['milestones', 'A list of steps'], ['project', 'A project'], ['once', 'Do it once'], ['experience', 'An experience'], ['reduce', 'Do less of something'], ['open', 'Open-ended growth']] as const).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="font-bold">Target date<input type="date" value={g.targetDate ?? ''} onChange={(e) => changeTarget(g.id, { targetDate: e.target.value })} /></label>
        {['number', 'money', 'frequency', 'reduce'].includes(g.type) && <>
          <label className="font-bold">{g.type === 'reduce' ? 'Max' : 'Target'}<input type="number" inputMode="decimal" value={g.target ?? ''} onChange={(e) => changeTarget(g.id, { target: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
          {g.type !== 'money' && <label className="font-bold">Unit<input value={g.unit ?? ''} placeholder="books, km…" onChange={(e) => set((x) => { x.unit = e.target.value; })} /></label>}
          <label className="font-bold col-span-2">Counts automatically from<select value={g.source ?? ''} onChange={(e) => set((x) => { x.source = (e.target.value || undefined) as Goal['source']; x.sourceRef = undefined; })}><option value="">Nothing (I’ll update it myself)</option>{SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {g.source === 'habit' && <label className="font-bold col-span-2">Which habit<select value={g.sourceRef ?? ''} onChange={(e) => set((x) => { x.sourceRef = e.target.value; })}><option value="">Pick one</option>{s.habits.map((h) => <option key={h.id} value={h.id}>{h.icon} {h.name}</option>)}</select></label>}
          {g.source === 'savings' && <label className="font-bold col-span-2">Which savings goal<select value={g.sourceRef ?? ''} onChange={(e) => set((x) => { x.sourceRef = e.target.value; })}><option value="">Pick one</option>{s.savingsGoals.map((h) => <option key={h.id} value={h.id}>{h.icon} {h.name}</option>)}</select></label>}
          {(g.source === 'tasks' || g.source === 'media') && <label className="font-bold col-span-2">Only ones containing<input value={g.sourceRef ?? ''} placeholder={g.source === 'media' ? 'show, documentary…' : 'e.g. apply'} onChange={(e) => set((x) => { x.sourceRef = e.target.value || undefined; })} /></label>}
        </>}
      </div>

      {g.type !== 'open' && !['milestones', 'project', 'once', 'experience'].includes(g.type) && (
        <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); const n = Number(amt); if (n) { addProgress(g.id, n); setAmt(''); } }}>
          <input type="number" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="Add progress (or −)" aria-label="Add progress" className="flex-1" />
          <Button type="submit" size="sm">Add</Button>
        </form>
      )}

      <Section title="Steps">
        {g.milestones.map((m) => (
          <label key={m.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={m.done} onChange={() => set((x) => { const y = x.milestones.find((z) => z.id === m.id); if (y) { y.done = !y.done; y.doneOn = y.done ? dateKey(Date.now()) : undefined; } })} className="h-5 w-5" />
            <span className={cx('flex-1', m.done && 'line-through text-muted')}>{m.title}</span>
            <button type="button" aria-label={`Remove ${m.title}`} onClick={() => set((x) => { x.milestones = x.milestones.filter((z) => z.id !== m.id); })} className="text-muted px-2">✕</button></label>))}
        <form className="flex gap-2 mt-1" onSubmit={(e) => { e.preventDefault(); if (ms.trim()) { set((x) => { x.milestones.push({ id: uid('ms'), title: ms.trim(), done: false }); }); setMs(''); } }}>
          <input value={ms} onChange={(e) => setMs(e.target.value)} placeholder="Add a step" aria-label="Add a step" className="flex-1" /><Button type="submit" size="sm">Add</Button>
        </form>
      </Section>

      {kids.length > 0 && <Section title="Smaller goals">{kids.map((k) => <button key={k.id} type="button" onClick={() => onOpen(k.id)} className="block w-full text-left text-sm py-1">{k.status === 'done' ? '✅' : '○'} {k.title}</button>)}</Section>}

      <Section title="Why and what for">
        <div className="grid gap-2 text-sm">
          <textarea rows={2} value={g.motivation ?? ''} onChange={(e) => set((x) => { x.motivation = e.target.value; })} placeholder="Why this matters to me" aria-label="Motivation" />
          <input value={g.reward ?? ''} onChange={(e) => set((x) => { x.reward = e.target.value; })} placeholder="My reward when I do it" aria-label="Reward" />
          <textarea rows={2} value={g.futureMessage ?? ''} onChange={(e) => set((x) => { x.futureMessage = e.target.value; })} placeholder="A message to future me, shown when I finish" aria-label="Message to future self" />
          <textarea rows={2} value={g.notes ?? ''} onChange={(e) => set((x) => { x.notes = e.target.value; })} placeholder="Notes" aria-label="Notes" />
          <label className="font-bold">Part of a bigger goal<select value={g.parentId ?? ''} onChange={(e) => set((x) => { x.parentId = e.target.value || undefined; })}><option value="">No</option>{(s.goals ?? []).filter((x) => x.id !== g.id && !x.parentId).map((x) => <option key={x.id} value={x.id}>{x.icon} {x.title}</option>)}</select></label>
          <div className="flex flex-wrap gap-1.5">{CATEGORIES.map((c) => { const on = g.categories.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => set((x) => { x.categories = on ? x.categories.filter((y) => y !== c) : [...x.categories, c]; })} className={cx('rounded-full border-2 px-2.5 min-h-8 text-xs font-bold', on ? 'border-accent text-accent' : 'border-line text-muted')}>{c}</button>; })}</div>
        </div>
      </Section>

      {(g.changes?.length || g.log.length) ? <Section title="History">
        <div className="text-xs text-muted space-y-0.5">
          {g.log.slice(-8).reverse().map((l) => <div key={l.id}>{new Date(l.at).toLocaleDateString()}: {l.amount > 0 ? '+' : ''}{l.amount}{l.note ? ` (${l.note})` : ''}</div>)}
          {g.changes?.slice(-5).reverse().map((c, i) => <div key={i}>{new Date(c.at).toLocaleDateString()}: changed from {c.target ?? '—'} by {c.targetDate ?? 'no date'}</div>)}
        </div>
      </Section> : null}

      <div className="grid grid-cols-2 gap-2 mt-4">
        {g.status !== 'done' ? <Button variant="primary" onClick={() => { const t = accomplish(g.id, true); toast(t ? '🏆 Added to your trophy case!' : 'Marked done', 'good'); onClose(); }}>I did it! 🏆</Button> : <Button onClick={() => set((x) => { x.status = 'active'; x.completedOn = undefined; })}>Reopen</Button>}
        <Button onClick={() => { if (confirm('Delete this goal? (Use “Let go” to keep it in your history.)')) { act((st: AppState) => { st.goals = st.goals?.filter((x) => x.id !== g.id); }); onClose(); } }}>Delete</Button>
      </div>
    </Sheet>
  );
}

// ── Trophy case ─────────────────────────────────────────────
const KIND_ICON: Record<Trophy['kind'], string> = { trophy: '🏆', medal: '🥇', plaque: '🪧', badge: '🎖️', certificate: '📜', custom: '⭐' };

export function TrophiesTracker() {
  const s = useApp(); const list = s.trophies ?? [];
  const [year, setYear] = useState(''); const [kind, setKind] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const years = [...new Set(list.map((t) => t.date.slice(0, 4)))].sort().reverse();
  const shown = list.filter((t) => (!year || t.date.startsWith(year)) && (!kind || t.kind === kind)).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Trophy case</span></h2>
      <p className="text-muted text-sm mt-1">Everything you’ve pulled off. Finished goals land here, and you can give yourself a trophy for anything, goal or not.</p>
      <Button block variant="primary" className="mt-3" onClick={() => { const t = saveTrophy({ title: '', kind: 'trophy', icon: '🏆' }); setOpen(t.id); }}>+ Give myself a trophy</Button>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <select aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)}><option value="">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
        <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All kinds</option>{Object.keys(KIND_ICON).map((k) => <option key={k} value={k}>{KIND_ICON[k as Trophy['kind']]} {k}</option>)}</select>
      </div>
      <div className="grid grid-cols-3 gap-2 mt-3">
        {shown.map((t) => (
          <button key={t.id} type="button" onClick={() => setOpen(t.id)} className="rounded-2xl border-2 border-line bg-surface p-2 text-center aspect-[3/4] flex flex-col items-center justify-center">
            <div className="text-4xl">{t.icon || KIND_ICON[t.kind]}</div>
            <div className="text-xs font-bold mt-1 line-clamp-2">{t.title || 'Untitled'}</div>
            <div className="text-[10px] text-muted">{t.date}</div>
          </button>))}
      </div>
      {!shown.length && <Card className="mt-2"><p className="text-sm text-muted">Empty shelf for now. Ideas: “advocated for myself”, “finished a hard semester”, “went somewhere alone for the first time”.</p></Card>}
      <TrophySheet id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function TrophySheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const s = useApp(); const t = s.trophies?.find((x) => x.id === id);
  const img = usePhoto(t?.photoIds?.[0]);
  if (!t) return null;
  const set = (f: (x: Trophy) => void) => act((st: AppState) => { const x = st.trophies?.find((y) => y.id === t.id); if (x) f(x); });
  const goal = t.goalId ? s.goals?.find((g) => g.id === t.goalId) : undefined;
  return (
    <Sheet open onClose={() => { if (!t.title.trim()) act((st: AppState) => { st.trophies = st.trophies?.filter((x) => x.id !== t.id); }); onClose(); }} title="Trophy" wide>
      <div className="flex gap-1.5 mb-2">{(Object.keys(KIND_ICON) as Trophy['kind'][]).map((k) => <button key={k} type="button" aria-pressed={t.kind === k} aria-label={k} onClick={() => set((x) => { x.kind = k; x.icon = KIND_ICON[k]; })} className={cx('h-11 w-11 rounded-xl border-2 text-xl', t.kind === k ? 'border-accent bg-accent/10' : 'border-line')}>{KIND_ICON[k]}</button>)}</div>
      <input value={t.title} autoFocus onChange={(e) => set((x) => { x.title = e.target.value; })} placeholder="What did you do?" aria-label="Title" className="font-bold w-full" />
      <div className="grid grid-cols-2 gap-2 mt-2 text-sm">
        <label className="font-bold">Date<input type="date" value={t.date} onChange={(e) => set((x) => { x.date = e.target.value; })} /></label>
        <label className="font-bold">Area<select value={t.category ?? ''} onChange={(e) => set((x) => { x.category = e.target.value || undefined; })}><option value="">—</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="font-bold col-span-2">Collection<input value={t.collection ?? ''} onChange={(e) => set((x) => { x.collection = e.target.value || undefined; })} placeholder="e.g. Brave things, 2027" /></label>
      </div>
      {goal && <p className="text-xs text-muted mt-2">From your goal “{goal.title}”{t.timeTaken ? ` · took ${t.timeTaken}` : ''}</p>}
      {t.pastSelfMessage && <Card className="mt-2 !bg-accent/10"><div className="text-xs font-bold uppercase text-muted">A message from past you</div><p className="mt-1 italic">{t.pastSelfMessage}</p></Card>}
      <div className="grid gap-2 mt-2 text-sm">
        <textarea rows={2} value={t.description ?? ''} onChange={(e) => set((x) => { x.description = e.target.value; })} placeholder="What it took / what happened" aria-label="Description" />
        <textarea rows={2} value={t.reflection ?? ''} onChange={(e) => set((x) => { x.reflection = e.target.value; })} placeholder="How it feels" aria-label="Reflection" />
        <input value={t.reward ?? ''} onChange={(e) => set((x) => { x.reward = e.target.value; })} placeholder="My reward" aria-label="Reward" />
      </div>
      {img && <img src={img} alt="" className="mt-2 rounded-xl max-h-56" />}
      <label className="block text-sm font-bold mt-2">Photo<input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const pid = await savePhoto(f); set((x) => { x.photoIds = [pid, ...(x.photoIds ?? [])]; }); } }} className="block mt-1 text-xs" /></label>
      <div className="grid grid-cols-2 gap-2 mt-4">
        <Button variant="primary" onClick={onClose}>Done</Button>
        <Button onClick={() => { if (confirm('Remove this trophy?')) { act((st: AppState) => { st.trophies = st.trophies?.filter((x) => x.id !== t.id); }); onClose(); } }}>Remove</Button>
      </div>
    </Sheet>
  );
}

