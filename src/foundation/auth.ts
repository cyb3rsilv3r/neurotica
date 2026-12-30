// Authentication: Supabase Auth (email + password, or emailed magic link).
// The session is persisted by supabase-js; the app keeps working offline
// with the cached session and queues changes until it's back online.
import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

type State = { ready: boolean; session: Session | null };
let state: State = { ready: !supabase, session: null };
const ls = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; ls.forEach((l) => l()); };

if (supabase) {
  void supabase.auth.getSession().then(({ data }) => set({ ready: true, session: data.session }));
  supabase.auth.onAuthStateChange((_e, session) => set({ ready: true, session }));
}

export const auth = {
  get: () => state,
  userId: () => state.session?.user.id ?? null,
  subscribe: (l: () => void) => { ls.add(l); return () => ls.delete(l); },
  async signUp(email: string, password: string) { must(); const { error } = await supabase!.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) throw error; },
  async signIn(email: string, password: string) { must(); const { error } = await supabase!.auth.signInWithPassword({ email, password }); if (error) throw error; },
  async magicLink(email: string) { must(); const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) throw error; },
  async signOut() { must(); await supabase!.auth.signOut(); },
};
function must() { if (!supabase) throw new Error('Backend not connected yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'); }

export const useAuth = () => useSyncExternalStore(auth.subscribe, auth.get);

// ── Developer (owner) account ───────────────────────────────
// Only accounts listed in the server's app_admins table are the developer.
// That's checked by account id on the server (is_app_admin), never by a
// name or a link, so sharing the site or copying a username grants nothing.
let dev: { uid: string | null; yes: boolean } = { uid: null, yes: (() => { try { return localStorage.getItem('neurotica.dev') === '1'; } catch { return false; } })() };
const dls = new Set<() => void>();
async function checkDev() {
  const uid = state.session?.user.id ?? null;
  if (uid === dev.uid) return;
  let yes = false;
  if (uid && supabase) { try { const { data } = await supabase.rpc('is_app_admin'); yes = !!data; } catch { yes = dev.yes; } }
  dev = { uid, yes };
  try { localStorage.setItem('neurotica.dev', yes ? '1' : '0'); } catch { /* ignore */ }
  dls.forEach((l) => l());
}
if (supabase) { auth.subscribe(() => { if (state.ready) void checkDev(); }); if (state.ready) void checkDev(); }
else dev = { uid: null, yes: true }; // local-only dev build with no backend
export const isDeveloper = () => dev.yes && (!supabase || !!state.session);
export const useIsDeveloper = () => useSyncExternalStore((l) => { dls.add(l); const off = auth.subscribe(l); return () => { dls.delete(l); off(); }; }, isDeveloper);
