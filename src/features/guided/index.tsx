// "Do it with me": the full-screen step-by-step helper (digital body
// doubling) and the library of sequences you can start or edit.
import { useEffect, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import type { GuidedStep, GuidedTemplate } from '../../core/types';
import { useApp, toast } from '../../store/store';
import { Button, Card, Section, Sheet, cx } from '../../ui/kit';
import { say } from '../../assistant/voice';
import * as C from '../../core/commands';
import { addDays, dateKey, fromMin, hhmm, toMin } from '../../core/time';
import { TEMPLATES } from './templates';
import { allTemplates, deleteCustomTemplate, guidedBack, guidedDone, guidedFinish, guidedMinimize, guidedSkip, guidedSmaller, guidedStop, guidedTimer, saveCustomTemplate, startGuidedSession } from './session';

function useTick(on: boolean) { const [, f] = useState(0); useEffect(() => { if (!on) return; const i = setInterval(() => f((x) => x + 1), 1000); return () => clearInterval(i); }, [on]); }
const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Mounted once in the app: shows the active session, or a small pill when paused. */
export function GuidedHost() {
  const s = useApp(); const g = s.guided?.active;
  useTick(!!g?.timerEndsAt);
  const [stuck, setStuck] = useState(false); const [later, setLater] = useState(false); const [cheer, setCheer] = useState('');
  const timeLeft = g?.timerEndsAt ? g.timerEndsAt - Date.now() : 0;
  useEffect(() => { if (g?.timerEndsAt && timeLeft <= 0) { try { navigator.vibrate?.([200, 100, 200]); } catch { /* */ } toast(g.timerLabel === 'break' ? 'Break’s over. Back to it?' : 'Time’s up!', 'good'); guidedTimer(null); } }, [g?.timerEndsAt, timeLeft]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return null;
  const done = g.index >= g.steps.length;
  const cur = g.steps[g.index];
  const n = g.steps.filter((x) => x.status === 'done').length;

  if (g.minimized) return (
    <button type="button" onClick={() => guidedMinimize(false)} className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[66] rounded-full bg-accent text-accentInk shadow-lg px-4 min-h-11 font-bold flex items-center gap-2">
      <Play size={16} /> {g.icon} {g.name} · {Math.min(g.index + 1, g.steps.length)}/{g.steps.length}{g.timerEndsAt ? ` · ${mmss(timeLeft)}` : ''}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[70] bg-bg flex flex-col" role="dialog" aria-label={`Doing ${g.name} step by step`}>
      <div className="flex items-center gap-2 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2">
        <div className="flex-1 min-w-0"><div className="text-xs font-bold uppercase tracking-wide text-muted">Doing it with you</div><div className="font-display text-2xl truncate">{g.icon} {g.name}</div></div>
        <button type="button" aria-label="Pause and hide" onClick={() => guidedMinimize(true)} className="h-11 w-11 grid place-items-center rounded-full border-2 border-line"><Pause size={18} /></button>
        <button type="button" aria-label="Close for now (progress is kept)" onClick={() => guidedMinimize(true)} className="h-11 w-11 grid place-items-center rounded-full border-2 border-line"><X size={18} /></button>
      </div>
      <div className="flex gap-1 px-4" aria-label={`${n} of ${g.steps.length} steps done`}>{g.steps.map((x, i) => <div key={i} className={cx('h-1.5 flex-1 rounded-full', x.status === 'done' ? 'bg-accent' : x.status === 'skipped' ? 'bg-line' : i === g.index ? 'bg-accent/40' : 'bg-line/60')} />)}</div>

      <div className="flex-1 overflow-y-auto px-5 py-6 flex flex-col">
        {done ? (
          <div className="my-auto text-center">
            <div className="text-6xl">🎉</div>
            <div className="font-display text-3xl mt-3">{say('finished')}</div>
            <p className="text-muted mt-2">{n} step{n === 1 ? '' : 's'} done{g.steps.some((x) => x.status === 'skipped') ? `, ${g.steps.filter((x) => x.status === 'skipped').length} skipped` : ''}.</p>
            <Button block size="lg" variant="primary" className="mt-6" onClick={() => guidedFinish()}>{g.taskId ? 'Tick it off and close' : 'Close'}</Button>
          </div>
        ) : (<>
          <div className="text-sm font-bold text-muted">Step {g.index + 1} of {g.steps.length}</div>
          {cheer && <div className="text-sm font-bold text-accent mt-1">{cheer}</div>}
          <div className="font-display text-[2rem] leading-tight mt-2">{cur.title}</div>
          {cur.tip && <p className="mt-2 text-muted">{cur.tip}</p>}
          {cur.minutes && !g.timerEndsAt && <p className="mt-2 text-sm">About {cur.minutes} min</p>}
          {g.timerEndsAt && <div className="mt-4 rounded-2xl border-2 border-line bg-surface p-4 text-center"><div className="text-xs font-bold uppercase text-muted">{g.timerLabel === 'break' ? 'Break' : 'Timer'}</div><div className="font-display text-5xl tabular-nums">{mmss(timeLeft)}</div><button type="button" className="text-sm font-bold text-muted mt-1 min-h-9" onClick={() => guidedTimer(null)}>Cancel timer</button></div>}
          <div className="mt-auto pt-6 grid gap-2">
            <Button block size="lg" variant="primary" onClick={() => { setCheer(say('doneStep')); guidedDone(); }}>Done ✓</Button>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => setStuck(true)}>I’m stuck</Button>
              <Button onClick={() => { guidedSmaller(); setCheer(say('stuck')); }}>Break it down</Button>
              <Button onClick={() => guidedTimer(cur.minutes ?? 10)}>⏱ Timer{cur.minutes ? ` ${cur.minutes}m` : ''}</Button>
              <Button onClick={() => guidedTimer(5, 'break')}>I need a break</Button>
              <Button onClick={() => guidedSkip()}>Skip</Button>
              <Button onClick={() => setLater(true)}>Remind me later</Button>
            </div>
            <div className="flex justify-between">
              <button type="button" disabled={g.index === 0} onClick={() => guidedBack()} className="text-sm font-bold text-muted min-h-10 disabled:opacity-40">← Back a step</button>
              <button type="button" onClick={() => { guidedStop(); toast('Session ended', 'good'); }} className="text-sm font-bold text-bad min-h-10">Stop session</button>
            </div>
          </div>
        </>)}
      </div>

      <Sheet z="z-[80]" open={stuck} onClose={() => setStuck(false)} title="That’s okay. Pick one:">
        <div className="grid gap-2">
          <Button variant="primary" onClick={() => { guidedSmaller(); setStuck(false); setCheer(say('stuck')); }}>Give me smaller steps</Button>
          <Button onClick={() => { guidedTimer(2); setStuck(false); setCheer('Just 2 minutes. You can stop after.'); }}>Just do 2 minutes</Button>
          <Button onClick={() => { guidedTimer(5, 'break'); setStuck(false); }}>Take a 5-minute break first</Button>
          <Button onClick={() => { guidedSkip(); setStuck(false); }}>Skip this step for now</Button>
        </div>
      </Sheet>
      <Sheet z="z-[80]" open={later} onClose={() => setLater(false)} title="When should I nudge you?">
        <div className="grid gap-2">{[[30, 'In 30 minutes'], [60, 'In an hour'], [180, 'In 3 hours'], [-1, 'Tomorrow morning']].map(([m, l]) => (
          <Button key={m} onClick={() => {
            const now = new Date(); const nowMin = toMin(hhmm(now.getTime()));
            const tm = m === -1 ? { date: addDays(dateKey(now.getTime()), 1), time: s.settings.morningTime } : { date: dateKey(now.getTime() + (m as number) * 60_000), time: fromMin((nowMin + (m as number)) % 1440) };
            C.createTask({ title: `Finish: ${g.name}`, due: tm.date, time: tm.time, remind: true });
            guidedMinimize(true); setLater(false); toast(`I’ll remind you ${String(l).toLowerCase()}. Progress saved.`, 'good');
          }}>{l}</Button>))}</div>
      </Sheet>
    </div>
  );
}

/** Library page: start a sequence, or make your own. */
export function GuidedLibraryTracker() {
  const s = useApp(); const [edit, setEdit] = useState<GuidedTemplate | null>(null);
  const list = allTemplates(s);
  const areas = [...new Set(list.map((t) => t.area))];
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Do it with me</span></h2>
      <p className="text-muted text-sm mt-1">Pick something and I’ll walk you through it one step at a time. Stuck? Tap “I’m stuck” and it gets smaller. You can also ask the assistant: “help me do laundry”.</p>
      {s.guided?.active && <Card className="mt-3"><div className="font-bold">{s.guided.active.icon} {s.guided.active.name} is in progress</div><Button className="mt-2" variant="primary" onClick={() => guidedMinimize(false)}>Carry on</Button></Card>}
      {areas.map((a) => (
        <Section key={a} title={a[0].toUpperCase() + a.slice(1)}>
          <div className="grid grid-cols-2 gap-2">{list.filter((t) => t.area === a).map((t) => (
            <Card key={t.id} className="!p-3">
              <button type="button" className="text-left w-full" onClick={() => startGuidedSession({ template: t })}><div className="text-2xl">{t.icon}</div><div className="font-bold leading-tight mt-1">{t.name}</div><div className="text-xs text-muted">{t.steps.length} steps · ~{t.steps.reduce((x, y) => x + (y.minutes ?? 0), 0)} min</div></button>
              <button type="button" className="text-xs font-bold text-accent mt-1 min-h-8" onClick={() => setEdit(t.custom ? t : { ...t, id: '', name: `${t.name} (mine)`, area: t.area })}>{t.custom ? 'Edit' : 'Copy & edit'}</button>
            </Card>))}</div>
        </Section>
      ))}
      <Button block className="mt-4" onClick={() => setEdit({ id: '', name: '', icon: '✨', area: 'mine', steps: [] })}>+ Make my own</Button>
      <TemplateEditor t={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function TemplateEditor({ t, onClose }: { t: GuidedTemplate | null; onClose: () => void }) {
  const [name, setName] = useState(''); const [icon, setIcon] = useState('✨'); const [text, setText] = useState('');
  useEffect(() => { if (t) { setName(t.name); setIcon(t.icon); setText(t.steps.map((x) => (x.minutes ? `${x.title} | ${x.minutes}` : x.title)).join('\n')); } }, [t]);
  if (!t) return null;
  const steps: GuidedStep[] = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [a, b] = l.split('|').map((x) => x.trim()); const orig = t.steps.find((x) => x.title === a); return { ...(orig ?? {}), title: a, minutes: b ? Number(b) || undefined : undefined }; });
  return (
    <Sheet open onClose={onClose} title={t.custom ? 'Edit sequence' : 'New sequence'}>
      <div className="grid grid-cols-[4rem_1fr] gap-2"><input value={icon} onChange={(e) => setIcon(e.target.value)} aria-label="Icon" className="text-center text-2xl" /><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Sunday reset" aria-label="Name" /></div>
      <label className="block text-sm font-bold mt-3">Steps, one per line <span className="font-normal text-muted">(add “| 10” for minutes)</span></label>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} className="w-full mt-1" placeholder={'Put music on | 1\nClear the desk | 5\nHoover | 10'} />
      <div className="grid grid-cols-[1fr_auto] gap-2 mt-3">
        <Button variant="primary" disabled={!name.trim() || !steps.length} onClick={() => { saveCustomTemplate({ id: t.custom ? t.id : undefined, name: name.trim(), icon: icon || '✨', area: t.custom ? t.area : 'mine', steps }); toast('Saved to your sequences', 'good'); onClose(); }}>Save</Button>
        {t.custom && <Button onClick={() => { deleteCustomTemplate(t.id); onClose(); }}>Delete</Button>}
      </div>
    </Sheet>
  );
}

export { TEMPLATES };
