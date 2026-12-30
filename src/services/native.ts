// Android app (Capacitor) only. Hands the next couple of days of alarms,
// check-ins and leave-by reminders to the phone so they ring while the app
// is closed. Re-plans when your data changes and when the app opens.
// Nothing leaves the phone: these are local notifications, no push server.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App } from '@capacitor/app';
import { getState, subscribeApp } from '../store/store';
import { noteId, upcomingNotes } from '../core/upcoming';

export const isNative = () => { try { return Capacitor.isNativePlatform(); } catch { return false; } };

let timer: ReturnType<typeof setTimeout> | undefined;
let last = '';

async function replan() {
  const notes = upcomingNotes(getState(), Date.now());
  const sig = JSON.stringify(notes.map((n) => [n.key, n.at]));
  if (sig === last) return;
  last = sig;
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  if (!notes.length) return;
  await LocalNotifications.schedule({
    notifications: notes.map((n) => ({
      id: noteId(n.key), title: n.title, body: n.body,
      channelId: n.alarm ? 'alarms' : 'reminders',
      schedule: { at: new Date(n.at), allowWhileIdle: true },
      extra: { key: n.key },
    })),
  });
}

const soon = () => { clearTimeout(timer); timer = setTimeout(() => { replan().catch((e) => console.warn('notify plan', e)); }, 1500); };

export async function startNative() {
  if (!isNative()) return;
  document.documentElement.classList.add('native-app');
  try {
    await LocalNotifications.createChannel({ id: 'alarms', name: 'Alarms', description: 'Task alarms, check-ins and time to leave', importance: 5, vibration: true, visibility: 1 });
    await LocalNotifications.createChannel({ id: 'reminders', name: 'Reminders', description: 'Gentle reminders', importance: 3, visibility: 1 });
    const p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') await LocalNotifications.requestPermissions();
  } catch (e) { console.warn('notify setup', e); }
  subscribeApp(soon);
  App.addListener('appStateChange', ({ isActive }) => { if (isActive) { last = ''; soon(); } });
  App.addListener('backButton', ({ canGoBack }) => { if (canGoBack) history.back(); else void App.minimizeApp(); });
  soon();
}

/** For Settings: can this phone ring exact alarms? */
export async function nativeStatus(): Promise<{ display: string; exact: string } | null> {
  if (!isNative()) return null;
  const p = await LocalNotifications.checkPermissions();
  let exact = 'unknown';
  try { exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm; } catch { /* older Android: always allowed */ exact = 'granted'; }
  return { display: p.display, exact };
}
export async function openExactAlarmSettings() { try { await LocalNotifications.changeExactNotificationSetting(); } catch { /* not needed on this Android */ } }
