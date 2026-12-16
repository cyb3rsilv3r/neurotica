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
