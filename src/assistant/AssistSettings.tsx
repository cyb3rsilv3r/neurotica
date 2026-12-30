// Assistant settings: how involved it is (overall and per area), how it
// talks, pauses and quiet hours. Pauses never change saved preferences.
import type { AssistLevel } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { Button, Card, Section, cx } from '../ui/kit';
import { AREAS, LEVELS, assistOf, clearAreaLevel, isQuiet, pauseFor, setLevel, setQuiet, unmuteAll } from './levels';
import { startSetup } from './flows';

export function AssistantSettingsTracker() {
  const s = useApp(); const a = assistOf(s);
  const quiet = isQuiet(s);
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Your assistant</span></h2>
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
