// ─────────────────────────────────────────────────────────────
// Platform service interfaces. The UI and engine only ever talk to
// these. Browser implementations live in ./browser; a Capacitor
// build can register native implementations in ./index.ts.
// ─────────────────────────────────────────────────────────────
import type { AppEntry } from '../core/types';
import type { BlockingSnapshot } from './nativeContract';

/** 'native' = works reliably only once a native Android service exists. */
export type Capability = 'full' | 'partial' | 'simulated' | 'unavailable';

export interface CapabilityReport { capability: Capability; note: string }

export interface NotificationService {
  report(): CapabilityReport;
  permission(): 'granted' | 'denied' | 'default' | 'unsupported';
  requestPermission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'>;
  show(n: { title: string; body: string; tag: string; urgent: boolean }): Promise<void>;
}

export interface SchedulerService {
  report(): CapabilityReport;
  /** Ask to be woken at `at` (epoch ms). Browser: only while the page is open. */
  schedule(id: string, at: number, cb: () => void): void;
  cancel(id: string): void;
  /** Subscribe to app resume (tab visible / Android onResume). */
  onResume(cb: () => void): () => void;
}

export interface StorageService {
  report(): CapabilityReport;
  load<T>(key: string): Promise<T | null>;
  save<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface AppBlockingService {
  report(): CapabilityReport;
  /** Push the full desired blocking state. Idempotent. */
  sync(snapshot: BlockingSnapshot): Promise<void>;
  /** Simulated in the browser; native would check foreground app. */
  isBlocked(packageId: string): boolean;
  readonly simulated: boolean;
}

export interface InstalledAppsService {
  report(): CapabilityReport;
  list(): Promise<Pick<AppEntry, 'name' | 'packageId'>[]>;
}

export interface VibrationService { report(): CapabilityReport; vibrate(pattern: number[]): void }

export interface SpeechService { report(): CapabilityReport; speak(text: string): void; cancel(): void }

export interface PermissionsService {
  report(): CapabilityReport;
  /** Native-only permissions a future Android build will request. */
  nativeRequirements(): { id: string; label: string; why: string }[];
}

export interface Services {
  platform: 'browser' | 'android';
  notifications: NotificationService;
  scheduler: SchedulerService;
  storage: StorageService;
  blocking: AppBlockingService;
  installedApps: InstalledAppsService;
  vibration: VibrationService;
  speech: SpeechService;
  permissions: PermissionsService;
}
