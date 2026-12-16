// Phone — settings & notifications.
import { loadExamples, startFresh } from '../store/fresh';
import { useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Trash2, Bell } from 'lucide-react';
import type { AppState, Settings } from '../core/types';
import { act, getState, replaceState, toast, useApp, useNow } from '../store/store';
import * as A from '../core/actions';
import { activeLocks, activeOverride } from '../core/engine';
import { fmtDuration, relDay, dateKey, fmtTime } from '../core/time';
import { services } from '../services';
import { loadPhoto } from '../services/photos';
import { initialState } from '../core/defaults';
import { Badge, Button, Card, Chips, Empty, Field, NativeTag, NumberInput, Section, Segmented, SimTag, Toggle, askConfirm, cx } from '../ui/kit';
import { CATEGORIES, TRACKERS } from './catalog';
import { ListCard } from './shared';

const set = (p: Partial<Settings>) => act(A.updateSettings, p);

// ── Inbox ───────────────────────────────────────────────────
export function InboxTracker() {
  const s = useApp(); const now = useNow(30_000); const today = dateKey(now);
  const unread = s.inbox.filter((i) => !i.read).length;
  return (
    <div>
      <div className="flex gap-2"><Button size="sm" disabled={!unread} onClick={() => act(A.markInbox, 'all')}>Mark all read</Button><Button size="sm" variant="quiet" onClick={() => act(A.clearInbox)}>Clear read</Button></div>
      <div className="mt-3">{s.inbox.length ? <ListCard>{s.inbox.slice(0, 100).map((i) => (
        <button key={i.id} className="w-full text-left py-2.5 flex gap-3 items-start" onClick={() => { act(A.markInbox, i.id); if (i.route) act(A.go, i.route); }}>
          <span className={cx('mt-1.5 h-2.5 w-2.5 rounded-full shrink-0', i.read ? 'bg-transparent' : 'bg-accent')} aria-label={i.read ? undefined : 'Unread'} />
          <span className="flex-1 min-w-0"><span className="block font-bold">{i.title}</span><span className="block text-sm text-muted">{i.body}</span><span className="block text-xs text-muted mt-0.5">{relDay(dateKey(i.at), today)} · {fmtTime(i.at, s.settings.timeFormat)}</span></span>
        </button>
      ))}</ListCard> : <Empty icon="📭" title="Inbox zero" body="Alarms, bill reminders, trial endings and watering nudges collect here." />}</div>
    </div>
  );
}

// ── Reminder preferences ────────────────────────────────────
export function RemindersTracker() {
  const s = useApp(); const st = s.settings;
  const [perm, setPerm] = useState(services.notifications.permission());
  return (
    <div>
      <Card>
        <div className="flex items-center justify-between gap-3 py-1"><div><div className="font-bold">Browser notifications</div><div className="text-sm text-muted">Permission: {perm}</div></div>
          {perm !== 'granted' && perm !== 'unsupported' && <Button size="sm" variant="primary" onClick={async () => { const p = await services.notifications.requestPermission(); setPerm(p); if (p === 'granted') set({ browserNotifications: true }); }}><Bell size={14} /> Allow</Button>}</div>
        <Toggle checked={st.browserNotifications} disabled={perm !== 'granted'} onChange={(v) => set({ browserNotifications: v })} label="Show system notifications" hint="Only while Neurotica is open in your browser." />
        <div className="text-xs text-muted flex gap-2 items-center pb-1"><NativeTag /> Notifications when the app is closed need the Android build.</div>
      </Card>
      <Section title="Bills & renewals">
        <Card><Field label="Default bill reminder"><NumberInput value={st.billRemindDays} min={0} max={30} suffix="days before" onChange={(n) => set({ billRemindDays: n })} /></Field><p className="text-xs text-muted">Each bill and subscription can override this.</p></Card>
      </Section>
      <Section title="Quiet hours">
        <Card>
          <Toggle checked={st.quietEnabled} onChange={(v) => set({ quietEnabled: v })} label="Quiet hours" hint="No sound, vibration or pop-up notifications. Reminders still collect in the inbox." />
          {st.quietEnabled && <div className="grid grid-cols-2 gap-3"><Field label="From"><input type="time" value={st.quietStart} onChange={(e) => set({ quietStart: e.target.value })} /></Field><Field label="To"><input type="time" value={st.quietEnd} onChange={(e) => set({ quietEnd: e.target.value })} /></Field></div>}
        </Card>
      </Section>
    </div>
  );
}

// ── Alarm settings ──────────────────────────────────────────
export function AlarmSettingsTracker() {
  const s = useApp(); const now = useNow(1000); const st = s.settings;
  const locks = activeLocks(s); const ovr = activeOverride(s, now);
  return (
    <div>
      <Card>
        <Field label="Default “ask again” interval"><NumberInput value={st.defaultRetryMin} min={1} max={240} suffix="min" onChange={(n) => set({ defaultRetryMin: n })} /></Field>
        <Toggle checked={st.alarmSound} onChange={(v) => set({ alarmSound: v })} label="Alarm sound" />
        <Toggle checked={st.vibration} onChange={(v) => set({ vibration: v })} label="Vibration" hint={services.vibration.report().capability === 'unavailable' ? 'Not supported in this browser.' : 'Android browsers only, while open.'} />
        <Toggle checked={st.voice} onChange={(v) => set({ voice: v })} label="Read alarms aloud" hint="Browser text-to-speech." />
        <Toggle checked={st.checkInAlarms} onChange={(v) => set({ checkInAlarms: v })} label="Alarms for check-ins" />
      </Card>
      <Card className="mt-3 !bg-warn/10 !border-warn/40 text-sm"><b>Honest limits:</b> in a browser, alarms ring only while Neurotica is open and can’t wake your phone or show on the lock screen. Persistent ringing, background alarms and lock-screen answers arrive with the Android app. <div className="mt-2"><NativeTag /></div></Card>
      <Section title="Strict mode (optional)">
        <Card>
          <Toggle checked={st.strictMode} onChange={(v) => { set({ strictMode: v }); if (!v) act(A.releaseAllLocks); }} label="Strikes & Distraction Lock" hint="Each “No, I didn’t” is a strike. Hit the limit and distracting apps lock until you say “Yes”." />
          {st.strictMode && (<>
            <Field label="Strikes before lock"><NumberInput value={st.strikeThreshold} min={1} max={10} onChange={(n) => set({ strikeThreshold: n })} /></Field>
            <Field label={<span className="flex gap-2 items-center">Apps to lock <SimTag /></span>}>
              <Chips multi value={st.restrictedAppIds} onChange={(v) => set({ restrictedAppIds: v })} options={s.apps.filter((a) => !a.protected).map((a) => ({ value: a.id, label: a.name }))} />
            </Field>
            <Field label="Emergency override length"><NumberInput value={st.overrideMin} min={1} max={240} suffix="min" onChange={(n) => set({ overrideMin: n })} /></Field>
            <p className="text-xs text-muted">Phone, messages and maps are never locked. App blocking is simulated in the browser; real blocking needs the Android app.</p>
            {locks.length > 0 && (
              <div className="mt-3 rounded-2xl border-2 border-bad/40 bg-bad/5 p-3">
                <div className="font-bold">🔒 {locks.length} lock{locks.length > 1 ? 's' : ''} active{ovr ? ` · override ${fmtDuration(ovr.endsAt - now)} left` : ''}</div>
                {locks.map((l) => <div key={l.id} className="text-sm">{l.title} · {l.strikes} strikes</div>)}
                <div className="grid grid-cols-2 gap-2 mt-2">{ovr ? <Button size="sm" onClick={() => act(A.endOverride)}>End override</Button> : <Button size="sm" onClick={() => act(A.startOverride)}>Override {st.overrideMin}m</Button>}<Button size="sm" variant="danger" onClick={() => act(A.releaseAllLocks)}>Unlock all now</Button></div>
              </div>
            )}
          </>)}
        </Card>
      </Section>
    </div>
  );
}

// ── Appearance ──────────────────────────────────────────────
export function AppearanceTracker() {
  const s = useApp(); const st = s.settings;
  return (
    <Card>
      <Field label="Theme"><Segmented value={st.theme} onChange={(theme) => set({ theme })} options={[{ value: 'academia', label: '🍷 Dark academia' }, { value: 'cozy', label: '☀️ Cozy day' }, { value: 'night', label: '🌙 Cozy night' }]} /></Field>
      <Toggle checked={st.showLabels} onChange={(v) => set({ showLabels: v })} label="Label objects in the bedroom" hint="Small name tags under the calendar, wallet, plant…" />
      <Toggle checked={st.showHotspots} onChange={(v) => set({ showHotspots: v })} label="Show hotspot outlines" hint="For lining up new artwork. Edit src/scene/bedroom.ts." />
      <p className="text-xs text-muted mt-2">The bedroom art is a placeholder. Custom artwork and more themes come later.</p>
    </Card>
  );
}

// ── Trackers on/off ─────────────────────────────────────────
export function TrackersTracker() {
  const s = useApp();
  return (
    <div>
      <p className="text-sm text-muted mb-3">Hide trackers you don’t use. Hidden trackers also stop adding items to your calendar and check-ins. Nothing is deleted.</p>
      {CATEGORIES.filter((c) => c.id !== 'phone').map((c) => (
        <Section key={c.id} title={`${c.emoji} ${c.object}`}>
          <Card className="!py-1">{TRACKERS.filter((t) => t.cat === c.id).map((t) => <Toggle key={t.id} checked={s.settings.enabledTrackers[t.id] !== false} onChange={(v) => act(A.toggleTracker, t.id, v)} label={`${t.icon} ${t.title}`} />)}</Card>
        </Section>
      ))}
    </div>
  );
}

// ── General ─────────────────────────────────────────────────
export function GeneralTracker({ openDev }: { openDev?: () => void }) {
  const s = useApp(); const st = s.settings;
  const fileRef = useRef<HTMLInputElement>(null);
  const exportData = async () => {
    const state = getState();
    const ids = new Set<string>([...state.photos.map((p) => p.photoId), ...state.food.map((f) => f.photoId), ...state.plants.map((p) => p.photoId)].filter(Boolean) as string[]);
    const photos: Record<string, string> = {};
    for (const id of ids) { const d = await loadPhoto(id); if (d) photos[id] = d; }
    const blob = new Blob([JSON.stringify({ app: 'neurotica', state, photos })], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `neurotica-backup-${dateKey(Date.now())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Backup downloaded.', 'good');
  };
  const importData = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      const state: AppState = data.state ?? data;
      if (!state || state.version !== 2 || !Array.isArray(state.tasks)) throw new Error('Not a Neurotica backup');
      askConfirm('Replace everything on this device with this backup?', async () => {
        for (const [id, d] of Object.entries((data.photos ?? {}) as Record<string, string>)) await services.storage.save(`photo:${id}`, d);
        replaceState(state, 'Backup restored.');
      });
    } catch (e) { toast(`Import failed: ${(e as Error).message}`, 'bad'); }
  };
  const caps = [['Notifications', services.notifications.report()], ['Background alarms', services.scheduler.report()], ['Storage', services.storage.report()], ['App blocking', services.blocking.report()], ['Vibration', services.vibration.report()], ['Voice', services.speech.report()]] as const;
  return (
    <div>
      <Card>
        <Field label="Your name"><input value={st.name} onChange={(e) => set({ name: e.target.value.slice(0, 30) })} placeholder="For the greeting" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Morning check-in"><input type="time" value={st.morningTime} onChange={(e) => e.target.value && set({ morningTime: e.target.value })} /></Field>
          <Field label="Nightly check-in"><input type="time" value={st.nightTime} onChange={(e) => e.target.value && set({ nightTime: e.target.value })} /></Field>
          <Field label="Awake from" hint="For availability"><input type="time" value={st.availStart} onChange={(e) => e.target.value && set({ availStart: e.target.value })} /></Field>
          <Field label="Until"><input type="time" value={st.availEnd} onChange={(e) => e.target.value && set({ availEnd: e.target.value })} /></Field>
        </div>
        <Field label="Time format"><Segmented value={st.timeFormat} onChange={(timeFormat) => set({ timeFormat })} options={[{ value: '12h', label: '12-hour' }, { value: '24h', label: '24-hour' }]} /></Field>
        <Field label="Week starts"><Segmented value={String(st.weekStart) as '0' | '1'} onChange={(v) => set({ weekStart: Number(v) as 0 | 1 })} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }]} /></Field>
      </Card>
      <Section title="Tracker settings">
        <Card>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Water goal"><NumberInput value={st.waterGoal} min={1} max={5000} onChange={(n) => set({ waterGoal: n })} /></Field>
            <Field label="Unit"><select value={st.waterUnit} onChange={(e) => set({ waterUnit: e.target.value as Settings['waterUnit'], waterStep: e.target.value === 'glass' ? 1 : e.target.value === 'ml' ? 250 : 8, waterGoal: e.target.value === 'glass' ? 8 : e.target.value === 'ml' ? 2000 : 64 })}><option value="glass">glasses</option><option value="ml">ml</option><option value="oz">oz</option></select></Field>
            <Field label="Per tap"><NumberInput value={st.waterStep} min={1} max={2000} onChange={(n) => set({ waterStep: n })} /></Field>
          </div>
        </Card>
      </Section>
      <Section title="Your data">
        <Card>
          <p className="text-sm text-muted mb-3">Everything stays on this device. Export a backup now and then.</p>
          <div className="grid grid-cols-2 gap-2"><Button onClick={exportData}><Download size={16} /> Export</Button><Button onClick={() => fileRef.current?.click()}><Upload size={16} /> Import</Button></div>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importData(f); }} />
          <div className="grid grid-cols-2 gap-2 mt-2">
            <Button onClick={() => askConfirm('Load example data? What you’ve logged is replaced; your settings stay.', loadExamples)}><RotateCcw size={16} /> Example data</Button>
            <Button onClick={() => askConfirm('Clear everything you’ve logged and start empty? Your settings, theme and name stay.', startFresh)}>Start fresh</Button>
            <Button variant="danger" onClick={() => askConfirm('Erase ALL data on this device? This can’t be undone.', () => replaceState(initialState(Date.now(), false), 'Fresh start.'))}><Trash2 size={16} /> Erase all</Button>
          </div>
        </Card>
      </Section>
      <Section title="What works where">
        <Card className="space-y-2">{caps.map(([n, r]) => <div key={n} className="flex gap-3 items-start"><Badge tone={r.capability === 'full' ? 'good' : r.capability === 'simulated' ? 'warn' : r.capability === 'partial' ? 'accent' : 'muted'} className="w-20 justify-center mt-0.5">{r.capability}</Badge><div><div className="font-bold text-sm">{n}</div><div className="text-xs text-muted">{r.note}</div></div></div>)}</Card>
      </Section>
      <Section title="Developer">
        <Card><Toggle checked={st.devPanel} onChange={(v) => set({ devPanel: v })} label="Test panel" hint="Small wrench in the corner for testing alarms." />{st.devPanel && openDev && <Button size="sm" onClick={openDev}>Open test panel</Button>}</Card>
      </Section>
    </div>
  );
}
