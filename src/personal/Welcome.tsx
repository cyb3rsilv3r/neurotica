// First run: sign in (or create an account) first, then Neura takes over
// and sets everything up by chatting. Someone who signs in on a new phone
// and already set up gets their room back instead of a second setup.
import { useEffect, useState } from 'react';
import { useAuth } from '../foundation/auth';
import { backendConfigured } from '../foundation/supabase';
import { useSync } from '../foundation';
import { SignInForm } from '../features/account';
import { readPrefs } from '.';
import { Onboarding, startNeuraSetup } from './Onboarding';

const flag = (k: string) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };

export function FirstRun() {
  const a = useAuth();
  const sy = useSync();
  const [noAccount, setNoAccount] = useState(() => flag('neurotica.noAccount'));
  const [since] = useState(() => Date.now());
  const [waited, setWaited] = useState(false);
  const signedIn = !!a.session;
  const needsSignIn = backendConfigured && !signedIn && !noAccount;

  // Signed in: give the first sync a moment, so an account that already moved in isn't set up twice.
  useEffect(() => { if (!signedIn) return; const t = setTimeout(() => setWaited(true), 8000); return () => clearTimeout(t); }, [signedIn]);
  const synced = !!sy.lastSyncAt && sy.lastSyncAt >= since - 60_000;
  const settled = !backendConfigured || noAccount || (signedIn && (synced || waited || sy.status === 'error' || sy.status === 'offline'));

  useEffect(() => {
    if (!settled || needsSignIn || flag('neurotica.manualSetup')) return;
    if (readPrefs().onboardingCompleted) return; // their setup came down with the sync
    startNeuraSetup();
  }, [settled, needsSignIn]);

  if (flag('neurotica.manualSetup') && !needsSignIn) return <Onboarding />;

  return (
    <div className="fixed inset-0 z-[70] bg-bg overflow-y-auto">
      <div className="mx-auto max-w-md px-5 pb-16 safe-top">
        <div className="pt-12 text-center">
          <div className="text-6xl" aria-hidden>🛋️</div>
          <h1 className="text-3xl font-semibold mt-4">Welcome to Neurotica</h1>
          <p className="serif-italic text-xl text-accent mt-2">for people who find planning sexy</p>
        </div>
        {needsSignIn && !a.ready && <p className="text-center text-muted mt-8">One moment…</p>}
        {needsSignIn && a.ready && (
          <div className="mt-8">
            <div className="rounded-3xl border-2 border-line bg-surface p-4"><SignInForm /></div>
            <p className="text-sm text-muted text-center mt-4">Once you’re in, Neura, your assistant, will set everything up with you.</p>
            <button type="button" onClick={() => { try { localStorage.setItem('neurotica.noAccount', '1'); } catch { /* */ } setNoAccount(true); }} className="block mx-auto mt-4 text-xs text-muted underline">Use it without an account (this phone only)</button>
          </div>
        )}
        {!needsSignIn && <p className="text-center text-muted mt-8">Getting your room ready…</p>}
      </div>
    </div>
  );
}
