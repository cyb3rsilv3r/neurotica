// Contract for a future native Android blocker (Strict mode only).
// Built from AppState by a pure function and handed to a Capacitor
// plugin, e.g. NeuroticaBlocker.sync({ snapshot: JSON.stringify(...) }).
import type { AppState } from '../core/types';
import { activeLocks, activeOverride, isBlocking } from '../core/engine';

export interface BlockingSnapshot {
  schema: 1;
  generatedAt: number;
  strictMode: boolean;
  enforcing: boolean;
  blockedPackageIds: string[];
  locks: { lockId: string; entryKey: string; title: string; strikes: number; activatedAt: number }[];
  overrideExpiresAt: number | null;
  protectedPackageIds: string[];
}

export function buildBlockingSnapshot(s: AppState, now: number): BlockingSnapshot {
  const prot = s.apps.filter((a) => a.protected).map((a) => a.packageId);
  const enforcing = isBlocking(s, now);
  return {
    schema: 1, generatedAt: now, strictMode: s.settings.strictMode, enforcing,
    blockedPackageIds: enforcing ? s.apps.filter((a) => !a.protected && s.settings.restrictedAppIds.includes(a.id)).map((a) => a.packageId) : [],
    locks: activeLocks(s).map((l) => ({ lockId: l.id, entryKey: l.key, title: l.title, strikes: l.strikes, activatedAt: l.activatedAt })),
    overrideExpiresAt: activeOverride(s, now)?.endsAt ?? null,
    protectedPackageIds: prot,
  };
}
