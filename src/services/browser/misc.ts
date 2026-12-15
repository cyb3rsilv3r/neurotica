import type { AppBlockingService, InstalledAppsService, PermissionsService, SchedulerService, SpeechService, VibrationService } from '../types';
import type { BlockingSnapshot } from '../nativeContract';

export function createBrowserScheduler(): SchedulerService {
  const timers = new Map<string, number>();
  return {
    report: () => ({ capability: 'partial', note: 'Timers run only while this tab is open. On reopen, everything is reconciled from timestamps; nothing is double-counted.' }),
    schedule(id, at, cb) {
      this.cancel(id);
      const delay = Math.min(Math.max(0, at - Date.now()), 2_147_000_000);
      timers.set(id, window.setTimeout(cb, delay));
    },
    cancel(id) { const t = timers.get(id); if (t) clearTimeout(t); timers.delete(id); },
    onResume(cb) {
      const v = () => { if (document.visibilityState === 'visible') cb(); };
      document.addEventListener('visibilitychange', v);
      window.addEventListener('focus', cb);
      window.addEventListener('pageshow', cb);
      return () => { document.removeEventListener('visibilitychange', v); window.removeEventListener('focus', cb); window.removeEventListener('pageshow', cb); };
    },
  };
}

/** SIMULATED. A browser cannot see or block other apps. */
export function createSimulatedBlocking(): AppBlockingService {
  let snap: BlockingSnapshot | null = null;
  return {
    simulated: true,
    report: () => ({ capability: 'simulated', note: 'Simulated only. Blocking applies inside this app’s test launcher. Real device blocking needs the native Android service.' }),
    async sync(s) {
      snap = s;
      try { localStorage.setItem('neurotica.blockingSnapshot.v2', JSON.stringify(s)); } catch { /* ignore */ }
    },
    isBlocked: (pkg) => !!snap?.enforcing && snap.blockedPackageIds.includes(pkg),
  };
}

export function createBrowserInstalledApps(): InstalledAppsService {
  return {
    report: () => ({ capability: 'unavailable', note: 'Browsers can’t list installed apps. Pick from the presets or add custom entries.' }),
    list: async () => [],
  };
}

export function createBrowserVibration(isEnabled: () => boolean): VibrationService {
  const ok = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  return {
    report: () => (ok ? { capability: 'partial', note: 'Works on Android Chrome while the app is open and after you’ve tapped the page.' } : { capability: 'unavailable', note: 'This browser doesn’t support vibration (iOS and most desktops).' }),
    vibrate(p) { if (ok && isEnabled()) try { navigator.vibrate(p); } catch { /* ignore */ } },
  };
}

export function createBrowserSpeech(isEnabled: () => boolean): SpeechService {
  const ok = typeof window !== 'undefined' && 'speechSynthesis' in window;
  return {
    report: () => (ok ? { capability: 'partial', note: 'Browser text-to-speech. Only speaks while the app is open.' } : { capability: 'unavailable', note: 'No speech synthesis in this browser.' }),
    speak(text) {
      if (!ok || !isEnabled()) return;
      try { const u = new SpeechSynthesisUtterance(text); u.rate = 1; u.pitch = 1.05; window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); } catch { /* ignore */ }
    },
    cancel() { if (ok) window.speechSynthesis.cancel(); },
  };
}

export function createBrowserPermissions(): PermissionsService {
  return {
    report: () => ({ capability: 'partial', note: 'Only notification permission exists in the browser.' }),
    nativeRequirements: () => [
      { id: 'POST_NOTIFICATIONS', label: 'Notifications', why: 'Show reminders on Android 13+.' },
      { id: 'SCHEDULE_EXACT_ALARM', label: 'Exact alarms', why: 'Fire reminders on time when the app is closed.' },
      { id: 'RECEIVE_BOOT_COMPLETED', label: 'Run at startup', why: 'Restore scheduled reminders after a restart.' },
      { id: 'BIND_ACCESSIBILITY_SERVICE / Usage access', label: 'App blocking', why: 'Detect when a restricted app opens and show the lock screen.' },
      { id: 'SYSTEM_ALERT_WINDOW', label: 'Display over other apps', why: 'Draw the lock screen over a restricted app.' },
      { id: 'QUERY_ALL_PACKAGES', label: 'See installed apps', why: 'Let you pick real apps to restrict.' },
    ],
  };
}
