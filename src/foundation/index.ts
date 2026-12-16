// Boots the foundation once for the whole app.
import { useSyncExternalStore } from 'react';
import { IdbDB, LocalStore } from './sync/store';
import { SyncEngine } from './sync/engine';
import { supabaseRemote } from './sync/supabaseRemote';
import { supabase } from './supabase';
import { auth } from './auth';
import { startBridge } from './bridge';
import { startLifeBridge } from './lifeBridge';

export const local = new LocalStore(new IdbDB());
export const sync = new SyncEngine(local, supabase ? supabaseRemote(supabase) : null, auth.userId);

let started = false;
export async function startFoundation() {
  if (started) return; started = true;
  try { await local.load(); } catch (e) { console.error('local store unavailable', e); } finally { local.markReady(); }
  startBridge(local, () => !!auth.userId());
  startLifeBridge(local, () => !!auth.userId());
  auth.subscribe(() => sync.soon(0));
  window.addEventListener('online', () => sync.soon(0));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync.soon(0); });
  setInterval(() => sync.soon(0), 60_000);
  sync.soon(0);
}

export const useLocal = () => { useSyncExternalStore(local.subscribe, local.version); return local; };
export const useSync = () => useSyncExternalStore(sync.subscribe, sync.getState);
