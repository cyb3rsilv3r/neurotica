// “Your day”: the morning briefing. Opens by itself when you finish your
// morning routine (once a day), and lives in the alarm clock as “Today”.
// One screen, empty sections hidden, then straight into planning.
import { CalendarClock } from 'lucide-react';
import type { AppState } from '../core/types';
import { act, getState, useApp } from '../store/store';
import * as A from '../core/actions';
import { agendaFor, type Entry } from '../core/agenda';
import { occursOn } from '../core/schedule';
import { timelineFor } from '../planner/model';
import { outsideEventsOn } from './calendars';
import { fmtTime, hhmm } from '../core/time';
import { Button, Card } from '../ui/kit';
import { useToday } from './planning';

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** Hours left today that nothing fixed is sitting on (from now, or wake time, until night check-in). */
export function freeMinutes(s: AppState, date: string, fromMin: number) {
  const end = toMin(s.settings.nightTime);
  const busy = timelineFor(s, date, date).blocks.filter((b) => b.locked || b.kind === 'external').map((b) => [Math.max(fromMin, toMin(b.start!)), Math.min(end, toMin(b.end!))] as const).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  let free = 0, t = fromMin;
  for (const [a, b] of busy) { if (a > t) free += a - t; t = Math.max(t, b); }
  return free + Math.max(0, end - t);
}

export function planMyDay(date: string) {
  try { localStorage.setItem('sd.panel', '2'); localStorage.setItem('sd.drawer', '1'); } catch { /* */ }
  const prev = getState().morning[date];
  act(A.saveMorning, { date, priorities: prev?.priorities ?? [], order: prev?.order ?? [], deferred: prev?.deferred ?? [], energy: prev?.energy, note: prev?.note, completedAt: prev?.completedAt ?? Date.now() });
  act(A.openCategory, 'planning');
}

export function BriefingTracker() {
  const s = useApp(); const today = useToday(); const tf = s.settings.timeFormat;
  const all = agendaFor(s, today, today);
  const by = (f: (e: Entry) => boolean) => all.filter(f);
  const fixed = [
    ...by((e) => e.src === 'event' || e.src === 'petvisit').map((e) => ({ t: e.time, title: `${e.icon} ${e.title}` })),
    ...outsideEventsOn(today).map((e) => ({ t: e.start, title: `🗓️ ${e.title}` })),
  ].sort((a, b) => (a.t ?? '').localeCompare(b.t ?? ''));
  const due = by((e) => !e.done && (e.src === 'task' || e.src === 'bill'));
  const meds = by((e) => e.src === 'med');
  const skin = s.routines.filter((r) => r.category.startsWith('skincare') && r.active && occursOn(r.schedule, today));
  const hygiene = s.habits.filter((h) => h.area === 'hygiene' && !h.archived && occursOn(h.schedule, today)).length;
  const pets = by((e) => e.src === 'petcare' && !e.done).length;
  const outfit = (s.outfits ?? []).find((o) => o.scheduled === today);
  const plants = by((e) => e.src === 'plant' && !e.done);
  const low = [...s.products.filter((p) => !p.finished && (p.stock === 'low' || p.stock === 'empty')).map((p) => p.name), ...(s.pets ?? []).flatMap((p) => p.supplies.filter((x) => x.level !== 'plenty').map((x) => x.name))];
  const free = freeMinutes(s, today, Math.max(toMin(hhmm(Date.now())), toMin(s.settings.morningTime)));
  const top = s.morning[today]?.priorities?.map((k) => all.find((e) => e.key === k)).find(Boolean) ?? due.sort((a, b) => (a.priority === 'high' ? -1 : 0) - (b.priority === 'high' ? -1 : 0))[0];
  const Line = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="py-2 border-t border-line first:border-0"><div className="text-[11px] font-bold uppercase tracking-wider text-muted">{label}</div><div className="mt-0.5">{children}</div></div>;
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Your day</span></h2>
      <p className="text-muted mt-1">{fixed.length ? `${fixed.length} fixed thing${fixed.length > 1 ? 's' : ''}` : 'Nothing fixed'} · about {Math.floor(free / 60)}h{free % 60 ? ` ${free % 60}m` : ''} free{top ? <> · top pick: <b className="text-ink">{top.title}</b></> : ''}</p>
      <Card className="mt-3">
        {fixed.length > 0 && <Line label="Fixed today">{fixed.map((f, i) => <div key={i}>{f.t ? <b className="tabular-nums">{fmtTime(f.t, tf)} </b> : null}{f.title}</div>)}</Line>}
        {due.length > 0 && <Line label="Due today">{due.slice(0, 6).map((e) => <div key={e.key}>{e.icon} {e.title}{e.time ? <span className="text-muted"> · {fmtTime(e.time, tf)}</span> : ''}</div>)}{due.length > 6 && <div className="text-muted text-sm">+{due.length - 6} more</div>}</Line>}
        {(meds.length > 0 || skin.length > 0 || hygiene > 0) && (
          <Line label="You">
            {meds.length > 0 && <div>💊 {meds.map((m) => `${m.title}${m.time ? ` ${fmtTime(m.time, tf)}` : ''}`).join(', ')}</div>}
            {skin.length > 0 && <div>🧴 Skincare: {skin.map((r) => `${r.name}${r.schedule.time ? ` (${fmtTime(r.schedule.time, tf)})` : ''}`).join(', ')}</div>}
            {hygiene > 0 && <div>🪥 {hygiene} hygiene thing{hygiene > 1 ? 's' : ''}</div>}
            {outfit && <div>👗 Wearing: {outfit.name}</div>}
            <div>💧 Water goal: {s.settings.waterGoal} {s.settings.waterUnit === 'glass' ? 'glasses' : s.settings.waterUnit}</div>
          </Line>
        )}
        {(pets > 0 || plants.length > 0 || low.length > 0) && (
          <Line label="Your things">
            {pets > 0 && <div>🐾 {pets} pet care job{pets > 1 ? 's' : ''}</div>}
            {plants.length > 0 && <div>🪴 Water {plants.map((p) => p.title.replace(/^Water /, '')).join(', ')}</div>}
            {low.length > 0 && <div>🛒 Running low: {low.slice(0, 4).join(', ')}</div>}
          </Line>
        )}
        {!fixed.length && !due.length && !meds.length && !skin.length && <p className="text-muted">A clear day. Pick one thing that would make it feel good.</p>}
      </Card>
      <Button block size="lg" variant="primary" className="mt-4" onClick={() => planMyDay(today)}><CalendarClock size={18} /> Plan my day</Button>
      <p className="text-xs text-muted mt-2 text-center">Opens your timeline with the Inbox beside it. Drag tasks into the free gaps.</p>
    </div>
  );
}
