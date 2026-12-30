// Phone → Account & sync, and Phone → Build status (feature registry).
import { useState } from 'react';
import { CloudOff, Cloud, RefreshCw, LogOut, Eye, EyeOff } from 'lucide-react';
import { useAuth, auth } from '../foundation/auth';
import { backendConfigured } from '../foundation/supabase';
import { useLocal, useSync, sync } from '../foundation';
import { playerStats } from '../foundation/services';
import { FEATURES, type FeatureStatus } from '../foundation/features';
import { toast } from '../store/store';
import { Badge, Button, Card, Field, Section, Segmented, cx } from '../ui/kit';

/** Sign in / create account / email link. Used in Account & sync and on the first-run welcome screen. */
export function SignInForm() {
  const [mode, setMode] = useState<'in' | 'up' | 'link'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const go = async () => {
    setBusy(true);
    try {
      if (mode === 'in') await auth.signIn(email.trim(), pw);
      else if (mode === 'up') { await auth.signUp(email.trim(), pw); if (!auth.get().session) setSent('Check your email and tap the link to confirm your account, then come back and sign in.'); }
      else { await auth.magicLink(email.trim()); setSent('Sign-in link sent. Open it on this phone.'); }
    } catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); }
  };
  return (
    <>
      <Segmented value={mode} onChange={(m) => { setMode(m); setSent(''); }} options={[{ value: 'in', label: 'Sign in' }, { value: 'up', label: 'Create account' }, { value: 'link', label: 'Email link' }]} />
      <form className="mt-2" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <Field label="Email"><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode !== 'link' && <Field label="Password" hint={mode === 'up' ? 'At least 8 characters.' : undefined}><PasswordInput value={pw} onChange={setPw} isNew={mode === 'up'} /></Field>}
        <Button type="submit" block variant="primary" className="mt-3" disabled={busy}>{busy ? 'One moment…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send link'}</Button>
      </form>
      {sent && <p className="text-sm mt-3 font-semibold">{sent}</p>}
      <p className="text-xs text-muted mt-3">Your data is private to your account. Photos are stored in private buckets.</p>
    </>
  );
}

export function AccountTracker() {
  const a = useAuth();
  const s = useSync();
  const local = useLocal();
  const stats = playerStats(local);

  if (!backendConfigured) return (
    <div>
      <Card className="!border-warn/50">
        <div className="flex items-center gap-2 font-bold"><CloudOff size={18} /> On this device only</div>
        <p className="text-sm text-muted mt-1">The cloud backend isn’t connected yet. Everything still works and saves here. Accounts, sync between devices and server reminders switch on once the Supabase project is linked.</p>
        <p className="text-xs text-muted mt-2">Developer: set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (see docs/SETUP.md).</p>
      </Card>
      <BuildStatus />
    </div>
  );

  return (
    <div>
      {a.session ? (
        <Card>
          <div className="flex items-center gap-2 font-bold"><Cloud size={18} /> Signed in</div>
          <p className="text-sm text-muted">{a.session.user.email}</p>
          <div className="grid grid-cols-3 gap-2 mt-3 text-center text-sm">
            <div><div className="font-display text-xl">{stats.xp}</div><div className="text-muted text-xs">XP · level {stats.level.level}</div></div>
            <div><div className="font-display text-xl">{stats.coins}</div><div className="text-muted text-xs">NeuroCoins</div></div>
            <div><div className="font-display text-xl">{stats.pending}</div><div className="text-muted text-xs">rewards pending</div></div>
          </div>
          <div className="mt-3 text-sm flex flex-wrap gap-2 items-center">
            <Badge tone={s.status === 'idle' ? 'good' : s.status === 'syncing' ? 'accent' : 'warn'}>{s.status}</Badge>
            <span className="text-muted">{local.pendingCount()} change{local.pendingCount() === 1 ? '' : 's'} waiting{s.lastSyncAt ? ` · last synced ${new Date(s.lastSyncAt).toLocaleTimeString()}` : ''}</span>
          </div>
          {s.lastError && <p className="text-xs text-bad mt-1">{s.lastError}</p>}
          {local.failedOps().length > 0 && (
            <div className="mt-3 rounded-2xl border-2 border-bad/40 p-3 text-sm">
              <b>{local.failedOps().length} change{local.failedOps().length > 1 ? 's' : ''} the server couldn’t accept</b>
              {local.failedOps().slice(0, 3).map((o) => <div key={o.opId} className="text-xs text-muted mt-1">{o.kind === 'rpc' ? o.fn : o.table}: {o.error}</div>)}
              <Button size="sm" className="mt-2" onClick={() => local.retryFailed()}>Try again</Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 mt-4">
            <Button onClick={() => void sync.sync()}><RefreshCw size={16} /> Sync now</Button>
            <Button variant="quiet" onClick={() => void auth.signOut()}><LogOut size={16} /> Sign out</Button>
          </div>
        </Card>
      ) : (
        <Card><SignInForm /></Card>
      )}
      <BuildStatus />
    </div>
  );
}

const TONE: Record<FeatureStatus, 'good' | 'accent' | 'muted' | 'warn'> = { built: 'good', prototype: 'accent', planned: 'muted', native: 'warn' };
const LABEL: Record<FeatureStatus, string> = { built: 'Built', prototype: 'Prototype', planned: 'Planned', native: 'Android only' };

export function BuildStatus() {
  const [phase, setPhase] = useState<'0' | '1' | '2' | '3' | '4'>('0');
  const list = FEATURES.filter((f) => String(f.phase) === phase);
  return (
    <Section title="Build status">
      <Segmented size="sm" value={phase} onChange={setPhase} options={['0', '1', '2', '3', '4'].map((p) => ({ value: p as typeof phase, label: `Phase ${p}` }))} />
      <div className="mt-3 rounded-3xl border-2 border-line bg-surface px-4 py-1 divide-y-2 divide-line/60">
        {list.map((f) => (
          <div key={f.id} className="py-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0"><div className={cx('font-semibold text-sm', f.status === 'planned' && 'text-muted')}>{f.title}</div><div className="text-xs text-muted">{f.area}{f.note ? ` · ${f.note}` : ''}</div></div>
            <Badge tone={TONE[f.status]}>{LABEL[f.status]}</Badge>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted mt-2 px-1">“Prototype” = works today on this device in the current app; it moves onto the cloud foundation in its phase.</p>
    </Section>
  );
}

/** Password field with a show/hide toggle (works with password managers). */
function PasswordInput({ value, onChange, isNew }: { value: string; onChange: (v: string) => void; isNew: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input type={show ? 'text' : 'password'} autoComplete={isNew ? 'new-password' : 'current-password'} minLength={8} required value={value}
        onChange={(e) => onChange(e.target.value)} className="!pr-12" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
        className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 grid place-items-center rounded-full text-muted hover:bg-surface2">
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
