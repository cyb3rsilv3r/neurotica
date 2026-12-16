// App-wide overlays: the ringing alarm, strict-mode lock banner, test panel.
import { useEffect, useRef, useState } from 'react';
import { AlarmClock, Check, X, Lock } from 'lucide-react';
import { act, useApp, useNow, persistNow } from '../store/store';
import * as A from '../core/actions';
import { activeLocks, activeOverride, isBlocking, ringing } from '../core/engine';
import { findEntry } from '../core/agenda';
import { dateKey, fmtDuration, fmtTime, HOUR, MIN } from '../core/time';
import { Badge, Button, Sheet, SimTag } from './kit';

/** Pillo-style: stays on screen and keeps chiming until answered. */
export function AlarmRinger() {
  const s = useApp();
  const now = useNow(1000);
  const keys = ringing(s, now);
  const key = keys[0];
  useChime(!!key && s.settings.alarmSound && !(s.settings.quietEnabled && false));
  if (!key) return null;
  const today = dateKey(now);
  const rt = s.alarms[key];
  const checkin = key.startsWith('checkin:');
  const e = checkin ? undefined : findEntry(s, key, today);
  const title = checkin ? (key.includes('morning') ? 'Morning check-in' : 'Nightly check-in') : e?.title ?? 'Reminder';
  return (
    <div className="fixed inset-0 z-[85] bg-[rgb(40_25_20/.55)] backdrop-blur-sm grid place-items-end md:place-items-center" role="alertdialog" aria-label={`Alarm: ${title}`}>
      <div className="w-full md:max-w-md bg-bg border-2 border-line rounded-t-4xl md:rounded-4xl p-6 safe-bottom animate-up text-center">
        <div className="mx-auto h-20 w-20 rounded-full bg-accent/20 text-accent grid place-items-center animate-bounce"><AlarmClock size={40} /></div>
        <p className="text-sm font-bold text-muted mt-4">{fmtTime(now, s.settings.timeFormat)}{rt && rt.rings > 1 ? ` · asked ${rt.rings} times` : ''}</p>
        <h2 className="text-2xl font-semibold mt-1">{e?.icon} {title}</h2>
        {e?.detail && <p className="text-muted">{e.detail}</p>}
        {checkin ? (
          <div className="grid gap-2 mt-6">
            <Button size="lg" variant="primary" onClick={() => act(A.startCheckInFromAlarm, key)}>Start check-in</Button>
            <Later k={key} checkin />
          </div>
        ) : (
          <>
            <p className="font-semibold mt-3">Did you do it?</p>
            <div className="grid gap-2 mt-4">
              <Button size="lg" variant="primary" onClick={() => act(A.answerAlarm, key, true)}><Check size={20} /> Yes, I did it</Button>
              <Button size="lg" onClick={() => act(A.answerAlarm, key, false)}><X size={20} /> No, I didn’t</Button>
            </div>
            <Later k={key} />
            <p className="text-xs text-muted mt-3">“No” rings again in {e?.alarm?.retryMin ?? s.settings.defaultRetryMin} min.{s.settings.strictMode ? ` Strict mode: each “No” is a strike (${rt?.strikes ?? 0}/${s.settings.strikeThreshold}).` : ''}</p>
          </>
        )}
        {keys.length > 1 && <Badge className="mt-3">{keys.length - 1} more waiting</Badge>}
      </div>
    </div>
  );
}

/** Snooze choices plus “not today”, so an alarm never nags on a loop. */
function Later({ k, checkin }: { k: string; checkin?: boolean }) {
  return (
    <div className="mt-3">
      <p className="text-xs font-bold text-muted mb-1.5">{checkin ? 'Not yet? Ask me again in' : 'Not now? Remind me in'}</p>
      <div className="grid grid-cols-3 gap-2">
        {[10, 30, 60].map((m) => <Button key={m} size="sm" onClick={() => act(A.snoozeAlarm, k, m)}>{m === 60 ? '1 hour' : `${m} min`}</Button>)}
      </div>
      <button type="button" onClick={() => act(A.dismissAlarmToday, k)} className="mt-2 text-sm font-bold text-muted underline min-h-10">{checkin ? 'Skip the check-in today' : 'Stop reminding me today'}</button>
    </div>
  );
}

function useChime(on: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!on) return;
    const play = () => {
      try {
        ctx.current ??= new (window.AudioContext || (window as any).webkitAudioContext)();
        const a = ctx.current; void a.resume?.();
        [784, 988, 1175, 988].forEach((f, i) => {
          const o = a.createOscillator(); const g = a.createGain(); o.type = 'triangle'; o.frequency.value = f;
          const t = a.currentTime + i * 0.18; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
          o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.17);
        });
      } catch { /* audio needs a user gesture first; the visual alarm still shows */ }
    };
    play();
    const i = setInterval(play, 2500);
    return () => clearInterval(i);
  }, [on]);
}

export function LockBanner() {
  const s = useApp(); const now = useNow(1000);
  if (!s.settings.strictMode) return null;
  const locks = activeLocks(s); const ovr = activeOverride(s, now);
  if (!locks.length) return null;
  return (
    <div className="fixed z-40 inset-x-0 bottom-0 safe-bottom px-3 pb-3 pointer-events-none">
      <div className="mx-auto max-w-md pointer-events-auto rounded-3xl border-2 border-bad/40 bg-bg shadow-cozy p-3 flex items-center gap-3">
        <Lock className="text-bad shrink-0" />
        <div className="flex-1 min-w-0 text-sm"><div className="font-bold flex gap-2 items-center">{isBlocking(s, now) ? 'Distraction Lock on' : `Override: ${fmtDuration((ovr?.endsAt ?? now) - now)}`} <SimTag /></div><div className="text-muted truncate">Finish: {locks.map((l) => l.title).join(', ')}</div></div>
        {ovr ? <Button size="sm" onClick={() => act(A.endOverride)}>End</Button> : <Button size="sm" onClick={() => act(A.startOverride)}>Override</Button>}
      </div>
    </div>
  );
}

export function DevPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp(); const now = useNow(1000);
  const [, force] = useState(0);
  const items: [string, () => void][] = [
    ['Ring a test alarm now', () => { act(A.dev.ringNow); onClose(); }],
    ['Jump ahead 10 min', () => act(A.dev.timeTravel, 10 * MIN)],
    ['Jump ahead 1 hour', () => act(A.dev.timeTravel, HOUR)],
    ['Jump ahead 1 day', () => act(A.dev.timeTravel, 24 * HOUR)],
    ['Back to real time', () => act(A.dev.resetClock)],
    ['Toggle strict mode', () => act(A.updateSettings, { strictMode: !s.settings.strictMode })],
    ['Toggle hotspot outlines', () => act(A.updateSettings, { showHotspots: !s.settings.showHotspots })],
    ['Save & reload page', () => { void persistNow().then(() => location.reload()); }],
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Test panel">
      <p className="text-sm text-muted">App clock: <b className="text-ink">{new Date(now).toLocaleString()}</b>{s.clockOffsetMs ? ' (time-travelling)' : ''}</p>
      <div className="grid grid-cols-2 gap-2 mt-3">{items.map(([l, f]) => <Button key={l} size="sm" className="!justify-start text-left" onClick={() => { f(); force((x) => x + 1); }}>{l}</Button>)}</div>
      <p className="text-xs text-muted mt-3">Hide this in Phone → General → Developer.</p>
    </Sheet>
  );
}
