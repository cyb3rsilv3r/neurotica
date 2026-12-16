// Small "is my planner saved to the cloud?" indicator for the header.
import { Cloud, CloudOff, RefreshCw, AlertTriangle, Check } from 'lucide-react';
import { act } from '../store/store';
import * as A from '../core/actions';
import { useAuth } from '../foundation/auth';
import { backendConfigured } from '../foundation/supabase';
import { useLocal, useSync, sync } from '../foundation';

export function SyncBadge() {
  const a = useAuth(); const s = useSync(); const local = useLocal();
  if (!backendConfigured) return null;
  const openAccount = () => act(A.go, { view: 'tracker', cat: 'phone', tracker: 'account' });
  const base = 'rounded-full px-2.5 min-h-9 text-[11px] font-bold flex items-center gap-1 border-2 whitespace-nowrap';
  if (!a.session) return <button type="button" onClick={openAccount} className={`${base} border-line text-muted`}><CloudOff size={13} /> Sign in to sync</button>;
  const pending = local.pendingCount(); const failed = local.failedOps().length;
  if (failed) return <button type="button" onClick={openAccount} className={`${base} border-bad/50 text-bad`}><AlertTriangle size={13} /> Sync issue</button>;
  if (s.status === 'offline') return <button type="button" onClick={() => void sync.sync()} className={`${base} border-warn/50 text-warn`}><CloudOff size={13} /> Offline · saved here</button>;
  if (s.status === 'syncing' || pending) return <span className={`${base} border-line text-muted`} aria-live="polite"><RefreshCw size={13} className="animate-spin" /> {pending ? `Saving ${pending}` : 'Syncing'}</span>;
  return <button type="button" onClick={() => void sync.sync()} aria-label="Synced. Tap to sync now." className={`${base} border-good/40 text-good`}><Cloud size={13} /><Check size={11} className="-ml-1" /> Synced</button>;
}
