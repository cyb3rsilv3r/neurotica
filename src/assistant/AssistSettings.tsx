// Assistant settings: how involved it is (overall and per area), how it
// talks, pauses and quiet hours. Pauses never change saved preferences.
import { useState } from 'react';
import type { AssistLevel } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { Button, Card, Section, cx } from '../ui/kit';
import { AREAS, LEVELS, assistOf, clearAreaLevel, isQuiet, pauseFor, setLevel, setQuiet, unmuteAll } from './levels';
import { startSetup } from './flows';
import { configOf, setCheckins, KINDS, INTERVALS } from './checkins';
import type { AppState } from '../core/types';

const setA = (f: (a: NonNullable<AppState['assist']>) => void) => act((st: AppState) => { f((st.assist ??= { level: 2, byArea: {}, muted: [], shown: {} })); });
const REFLECT_KINDS: [string, string][] = [['social', 'Social plans'], ['appointment', 'Appointments'], ['work', 'Work shifts'], ['class', 'Classes'], ['errand', 'Errands'], ['event', 'Other events']];
const every = (n: number) => (n === 0 ? 'Off' : n < 60 ? `Every ${n} min` : `Every ${n / 60} h`);

export function AssistantSettingsTracker() {
  const s = useApp(); const a = assistOf(s);
  const quiet = isQuiet(s);
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Neura, your assistant</span></h2>
      <p className="text-muted text-sm mt-1">Works offline. No AI, nothing leaves your phone. Everything it does uses the same buttons you’d use yourself, and you can undo it.</p>

      <Section title="How involved should I be?">
        <div className="grid gap-2">{LEVELS.map((l) => (
          <button key={l.n} type="button" aria-pressed={a.level === l.n} onClick={() => setLevel(l.n)}
            className={cx('text-left rounded-2xl border-2 p-3', a.level === l.n ? 'border-accent bg-accent/10' : 'border-line bg-surface')}>
            <div className="font-bold">{l.n}. {l.name}</div><div className="text-sm text-muted">{l.desc}</div>
          </button>))}
        </div>
      </Section>

      <Section title="Different level for some areas">
        <Card className="!p-2">{AREAS.map((ar) => (
          <div key={ar.id} className="flex items-center gap-2 py-1.5 border-b border-line last:border-0">
            <span className="flex-1 text-sm font-semibold">{ar.icon} {ar.name}</span>
            <select aria-label={`${ar.name} level`} value={a.byArea[ar.id] ?? ''} onChange={(e) => (e.target.value ? setLevel(Number(e.target.value) as AssistLevel, ar.id) : clearAreaLevel(ar.id))} className="!w-auto text-sm">
              <option value="">Same as overall</option>
              {LEVELS.map((l) => <option key={l.n} value={l.n}>{l.n}. {l.name}</option>)}
            </select>
          </div>))}
        </Card>
        <p className="text-xs text-muted mt-1">Example: level 5 for chores, level 2 for money.</p>
      </Section>

      <Section title="How I talk">
        <div className="grid grid-cols-3 gap-2">{([['calm', 'Calm', 'Short and quiet'], ['cheerful', 'Cheerful', 'Friendly secretary'], ['hype', 'Hype', 'Your biggest fan']] as const).map(([v, l, d]) => (
          <button key={v} type="button" aria-pressed={(s.settings.assistTone ?? 'cheerful') === v} onClick={() => act(A.updateSettings, { assistTone: v })}
            className={cx('rounded-2xl border-2 p-2 text-left', (s.settings.assistTone ?? 'cheerful') === v ? 'border-accent bg-accent/10' : 'border-line bg-surface')}><div className="font-bold text-sm">{l}</div><div className="text-xs text-muted">{d}</div></button>))}
        </div>
      </Section>

      <Section title="Personality">
        <Card>{([['curiosity', 'Curiosity', 'How much I ask about your life (reflections, reviews)'], ['encouragement', 'Encouragement', 'How often I cheer you on'], ['proactivity', 'Proactivity', 'How often I bring things up unasked']] as const).map(([k, l, d]) => {
          const v = a.dials?.[k] ?? 3;
          return (<div key={k} className="py-1.5"><div className="flex justify-between text-sm"><span className="font-bold">{l}</span><span className="text-muted">{v}/5</span></div>
            <input type="range" min={1} max={5} value={v} aria-label={l} onChange={(e) => setA((x) => { x.dials = { curiosity: 3, encouragement: 3, proactivity: 3, ...(x.dials ?? {}), [k]: Number(e.target.value) }; })} className="w-full" />
            <div className="text-xs text-muted">{d}</div></div>);
        })}<p className="text-xs text-muted mt-1">These are separate from how involved I am with tasks: you can have a very curious assistant that never nags, or the opposite.</p></Card>
      </Section>

      <Section title="Reflections">
        <Card>
          <div className="text-sm font-bold">When should I ask how things went?</div>
          <div className="grid grid-cols-3 gap-2 mt-1">{([['after', 'Right after'], ['evening', 'At night check-in'], ['never', 'Never']] as const).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={(a.reflect?.when ?? 'after') === v} onClick={() => setA((x) => { x.reflect = { off: [], depth: 'regular', ...(x.reflect ?? {}), when: v }; })} className={cx('rounded-xl border-2 min-h-10 text-xs font-bold', (a.reflect?.when ?? 'after') === v ? 'border-accent bg-accent/10' : 'border-line')}>{l}</button>))}</div>
          <div className="text-sm font-bold mt-3">How many questions?</div>
          <div className="grid grid-cols-4 gap-2 mt-1">{([['quick', 'Quick'], ['regular', 'Regular'], ['detailed', 'Detailed'], ['random', 'Surprise me']] as const).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={(a.reflect?.depth ?? 'regular') === v} onClick={() => setA((x) => { x.reflect = { off: [], when: 'after', ...(x.reflect ?? {}), depth: v }; })} className={cx('rounded-xl border-2 min-h-10 text-xs font-bold', (a.reflect?.depth ?? 'regular') === v ? 'border-accent bg-accent/10' : 'border-line')}>{l}</button>))}</div>
          <div className="text-sm font-bold mt-3">Ask about</div>
          {REFLECT_KINDS.map(([k, l]) => { const on = !(a.reflect?.off ?? []).includes(k); return (
            <label key={k} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={on} onChange={() => setA((x) => { const r = { off: [] as string[], depth: 'regular' as const, when: 'after' as const, ...(x.reflect ?? {}) }; r.off = on ? [...r.off, k] : r.off.filter((y) => y !== k); x.reflect = r; })} className="h-5 w-5" />{l}</label>); })}
        </Card>
      </Section>

      <CheckinSettings />

      <Section title="Give me a break">
        <Card>
          <p className="text-sm">{quiet ? (a.pausedUntil && a.pausedUntil > Date.now() ? `Paused until ${new Date(a.pausedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'It’s quiet hours right now.') : 'I’ll speak up at your chosen level.'} Alarms you set still ring.</p>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <Button size="sm" onClick={() => pauseFor(60)}>Quiet for 1 hour</Button>
            <Button size="sm" onClick={() => pauseFor(180)}>Quiet for 3 hours</Button>
            <Button size="sm" onClick={() => { const e = new Date(); e.setHours(23, 59, 0, 0); pauseFor(Math.round((+e - Date.now()) / 60000)); }}>Rest of today</Button>
            <Button size="sm" disabled={!a.pausedUntil} onClick={() => pauseFor(null)}>Un-pause</Button>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <label className="text-sm font-bold">Quiet hours from<input type="time" value={a.quiet?.from ?? ''} onChange={(e) => setQuiet(e.target.value ? { from: e.target.value, to: a.quiet?.to ?? '08:00' } : null)} /></label>
            <label className="text-sm font-bold">until<input type="time" value={a.quiet?.to ?? ''} onChange={(e) => e.target.value && setQuiet({ from: a.quiet?.from ?? '22:00', to: e.target.value })} /></label>
          </div>
        </Card>
      </Section>

      <Section title="More">
        <div className="grid gap-2">
          <Button onClick={() => { act(A.home); void startSetup(); document.querySelector<HTMLButtonElement>('.asst-btn')?.click(); }}>Run the chat setup again</Button>
          {a.muted.length > 0 && <Button onClick={unmuteAll}>Turn suggestions back on ({a.muted.length} muted)</Button>}
        </div>
      </Section>
    </div>
  );
}

function CheckinSettings() {
  const s = useApp(); const c = configOf(s);
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  return (
    <Section title="Check-ins">
      <Card>
        <label className="flex items-center justify-between gap-3"><span><span className="font-bold block">Check in on me</span><span className="text-xs text-muted">“You’re scheduled to be doing laundry right now. How’s it going?” Never adds strikes.</span></span>
          <input type="checkbox" checked={c.enabled} onChange={() => setCheckins({ enabled: !c.enabled })} className="h-6 w-6" /></label>
        {c.enabled && (<>
          <div className="mt-3">{KINDS.map((k) => (
            <div key={k.id} className="flex items-center gap-2 py-1 border-b border-line last:border-0">
              <span className="flex-1 text-sm">{k.icon} {k.name}</span>
              <select aria-label={`${k.name} check-ins`} value={c.every[k.id]} onChange={(e) => setCheckins({ every: { ...c.every, [k.id]: Number(e.target.value) } })} className="!w-auto text-sm">{INTERVALS.map((n) => <option key={n} value={n}>{every(n)}</option>)}</select>
            </div>))}</div>
          <label className="flex items-center gap-2 mt-3 text-sm"><input type="checkbox" checked={c.askWhenFree} onChange={() => setCheckins({ askWhenFree: !c.askWhenFree })} className="h-5 w-5" />When nothing’s planned, ask what I’m doing</label>
          <label className="block text-sm mt-2">Weekends, free time
            <select value={c.weekendEvery ?? ''} onChange={(e) => setCheckins({ weekendEvery: e.target.value === '' ? undefined : Number(e.target.value) })} className="mt-1"><option value="">Same as weekdays</option>{INTERVALS.map((n) => <option key={n} value={n}>{every(n)}</option>)}</select></label>
          <label className="block text-sm mt-2">Your own wording <span className="text-muted">(use {'{task}'})</span>
            <input value={c.wording ?? ''} onChange={(e) => setCheckins({ wording: e.target.value || undefined })} placeholder="Oi! Are you doing {task} or not?" className="mt-1" /></label>
          <div className="mt-3 rounded-xl bg-surface2 p-2.5 text-xs">
            <b>Honest limits:</b> check-ins appear while Neurotica is open. If you allow notifications, some phones (mostly Android Chrome) also show them while the app is in the background, but once it’s fully closed, a web app can’t check in. That needs the installable app later.
            {perm === 'default' && <Button size="sm" className="mt-2" onClick={async () => setPerm(await Notification.requestPermission())}>Allow notifications</Button>}
            {perm === 'denied' && <div className="mt-1">Notifications are blocked in your browser settings.</div>}
            {perm === 'granted' && <div className="mt-1">Notifications allowed ✓</div>}
          </div>
        </>)}
      </Card>
    </Section>
  );
}
