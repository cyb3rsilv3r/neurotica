// Service registry. Swap browser implementations for native ones here
// when running inside Capacitor (detect via (window as any).Capacitor?.isNativePlatform?.()).
import type { Services } from './types';
import { createBrowserStorage } from './browser/storage';
import { createBrowserNotifications } from './browser/notifications';
import { createBrowserInstalledApps, createBrowserPermissions, createBrowserScheduler, createBrowserSpeech, createBrowserVibration, createSimulatedBlocking } from './browser/misc';

export type Prefs = { notifications: boolean; vibration: boolean; voice: boolean };
const prefs: Prefs = { notifications: true, vibration: true, voice: false };
export function setServicePrefs(p: Partial<Prefs>) { Object.assign(prefs, p); }

export const services: Services = {
  platform: 'browser',
  storage: createBrowserStorage(),
  notifications: createBrowserNotifications(() => prefs.notifications),
  scheduler: createBrowserScheduler(),
  blocking: createSimulatedBlocking(),
  installedApps: createBrowserInstalledApps(),
  vibration: createBrowserVibration(() => prefs.vibration),
  speech: createBrowserSpeech(() => prefs.voice),
  permissions: createBrowserPermissions(),
};

export * from './types';
export { buildBlockingSnapshot } from './nativeContract';
