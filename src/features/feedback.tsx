// Personal test mode: a discreet button to jot down bugs and ideas while
// using the app, with the page you were on captured automatically, and a
// dashboard to sort them and export as Markdown or JSON. Stays on this
// device: nothing is sent anywhere.
import { useMemo, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import type { AppState, FeedbackItem } from '../core/types';
import { act, getState, toast, useApp } from '../store/store';
import { uid } from '../core/ids';
import { loadPhoto, savePhoto, usePhoto } from '../services/photos';
import { supabase } from '../foundation/supabase';
import { auth, useAuth } from '../foundation/auth';
import { useEffect } from 'react';
import { Button, Card, Section, Sheet, cx } from '../ui/kit';

export const VERSION = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
const TYPES: [FeedbackItem['type'], string][] = [['observation', '📝 Note'], ['bug', '🐞 Bug'], ['feature', '✨ Feature request'], ['design', '🎨 Design'], ['navigation', '🧭 Navigation'], ['inconvenience', '😤 Inconvenience'], ['missing', '🕳️ Missing'], ['idea', '💡 Idea']];
const STATUSES: [FeedbackItem['status'], string][] = [['new', 'New'], ['considering', 'Considering'], ['planned', 'Planned'], ['in-progress', 'In progress'], ['fixed', 'Fixed'], ['retest', 'Needs retesting'], ['resolved', 'Resolved']];

function context(s: AppState): FeedbackItem['context'] {
  const r = s.route as { view: string; cat?: string; tracker?: string };
  return { page: [r.view, r.cat, r.tracker].filter(Boolean).join(' › '), module: r.tracker ?? r.cat, version: VERSION, viewport: `${window.innerWidth}×${window.innerHeight}`, theme: s.settings.theme };
}

/** Floating button, only in test mode. */
export function FeedbackButton() {
  const s = useApp(); const [open, setOpen] = useState(false); const a = useAuth();
  useEffect(() => { if (a.session) void sendPendingNotes(); }, [a.session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (s.settings.testMode === false) return null;
  return (<>
    <button type="button" aria-label="Notepad: jot down a flaw or edit" onClick={() => setOpen(true)} className={cx('fixed left-3 z-[60] h-11 w-11', s.route.view === 'home' ? 'bottom-[calc(env(safe-area-inset-bottom)+7.75rem)]' : 'bottom-[calc(env(safe-area-inset-bottom)+4.5rem)]') + '  grid place-items-center rounded-full bg-accent text-accentInk shadow-lg'}><NotebookPen size={19} /></button>
    <FeedbackSheet open={open} onClose={() => setOpen(false)} />
  </>);
}

/** Save one note (used by the notepad and by the assistant: "note: …"). */
// ── shared tester notes (signed in): everyone's notes reach the owner ──
type Remote = { id: string; user_id: string; author: string | null; type: FeedbackItem['type']; text: string; has_solution: FeedbackItem['hasSolution'] | null; solution: string | null; priority: FeedbackItem['priority']; status: FeedbackItem['status']; context: FeedbackItem['context']; photo: string | null; created_at: string };
let sending = false;
/** Send any notes not sent yet. Quietly does nothing when signed out or offline. */
export async function sendPendingNotes() {
  if (sending || !supabase || !auth.userId()) return;
  sending = true;
  try {
    const st = getState(); const email = auth.get().session?.user.email ?? '';
    for (const f of (st.feedback ?? []).filter((x) => !x.remoteId)) {
      const photo = f.photoId ? await loadPhoto(f.photoId) : null;
      const { data, error } = await supabase.from('feedback_notes').insert({ author: (st.settings.name || email.split('@')[0] || 'Tester').slice(0, 60), type: f.type, text: f.text.slice(0, 4000), has_solution: f.hasSolution ?? null, solution: f.solution ?? null, priority: f.priority, context: { ...f.context, at: f.at }, photo: photo && photo.length < 600000 ? photo : null }).select('id').single();
      if (error || !data) break;
      act((s: AppState) => { const x = s.feedback?.find((y) => y.id === f.id); if (x) x.remoteId = data.id; });
    }
  } finally { sending = false; }
}

export function addFeedback(text: string, type: FeedbackItem['type'] = 'observation', priority: FeedbackItem['priority'] = 'medium', photoId?: string, fix?: { has: FeedbackItem['hasSolution']; text?: string }) {
  const item: FeedbackItem = { id: uid('fb'), at: Date.now(), type, text: text.trim(), priority, status: 'new', context: context(getState()), photoId, hasSolution: fix?.has, solution: fix?.has === 'yes' && fix.text?.trim() ? fix.text.trim() : undefined };
  act((s: AppState) => { (s.feedback ??= []).unshift(item); });
  void sendPendingNotes();
  return item;
}
const DRAFT = 'neurotica.notepadDraft';

function FeedbackSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp();
  const [type, setType] = useState<FeedbackItem['type']>('observation'); const [pri, setPri] = useState<FeedbackItem['priority']>('medium'); const [photo, setPhoto] = useState<string>();
  const [text, setTextRaw] = useState(() => { try { return localStorage.getItem(DRAFT) ?? ''; } catch { return ''; } });
  const setText = (v: string) => { setTextRaw(v); try { localStorage.setItem(DRAFT, v); } catch { /* */ } };
  const [has, setHas] = useState<FeedbackItem['hasSolution']>(); const [fix, setFixRaw] = useState(() => { try { return localStorage.getItem(`${DRAFT}.fix`) ?? ''; } catch { return ''; } });
  const setFix = (v: string) => { setFixRaw(v); try { localStorage.setItem(`${DRAFT}.fix`, v); } catch { /* */ } };
  const ctx = useMemo(() => (open ? context(getState()) : null), [open]);
  const today = (s.feedback ?? []).filter((f) => new Date(f.at).toDateString() === new Date().toDateString()).length;
  const save = (again: boolean) => {
    if (!text.trim()) return;
    addFeedback(text, type, pri, photo, { has, text: fix });
    setText(''); setFix(''); setHas(undefined); setPhoto(undefined); setType('observation'); setPri('medium');
    toast('Noted 📝', 'good');
    if (!again) onClose();
  };
  return (
    <Sheet z="z-[90]" open={open} onClose={onClose} title="Notepad">
      <label className="block text-sm font-bold">What’s the problem?
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="w-full mt-1 font-normal" placeholder="What’s wrong, annoying, missing, or should change?" aria-label="Problem" autoFocus /></label>
      <div className="text-sm font-bold mt-2">Is there a solution?</div>
      <div className="grid grid-cols-3 gap-2 mt-1">{([['yes', 'Yes'], ['unsure', 'Not sure'], ['no', 'No']] as const).map(([v, l]) => (
        <button key={v} type="button" aria-pressed={has === v} onClick={() => setHas(has === v ? undefined : v)} className={cx('rounded-xl border-2 min-h-10 text-sm font-bold', has === v ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{l}</button>))}</div>
      {has === 'yes' && <label className="block text-sm font-bold mt-2">What is it?
        <textarea value={fix} onChange={(e) => setFix(e.target.value)} rows={3} className="w-full mt-1 font-normal" placeholder="How you’d fix or change it" aria-label="Solution" autoFocus /></label>}
      <div className="flex flex-wrap gap-1.5 mt-2">{TYPES.map(([v, l]) => <button key={v} type="button" aria-pressed={type === v} onClick={() => setType(v)} className={cx('rounded-full border-2 px-2.5 min-h-8 text-xs font-bold', type === v ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{l}</button>)}</div>
      <div className="flex items-center gap-2 mt-2 text-sm">
        <span className="font-bold text-xs">Priority</span>
        {(['low', 'medium', 'high'] as const).map((p) => <button key={p} type="button" aria-pressed={pri === p} onClick={() => setPri(p)} className={cx('rounded-full border-2 px-2.5 min-h-8 text-xs font-bold capitalize', pri === p ? 'border-accent text-accent' : 'border-line text-muted')}>{p}</button>)}
        <label className="ml-auto text-xs font-bold text-accent cursor-pointer">{photo ? '📷 Added' : '📷 Screenshot'}<input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await savePhoto(f, 1400)); }} /></label>
      </div>
      {ctx && <p className="text-xs text-muted mt-2">Saved with: {ctx.page} · {ctx.viewport}</p>}
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Button variant="primary" disabled={!text.trim()} onClick={() => save(false)}>Save</Button>
        <Button disabled={!text.trim()} onClick={() => save(true)}>Save & add another</Button>
      </div>
      <button type="button" onClick={() => { onClose(); act((st: AppState) => { st.route = { view: 'tracker', cat: 'phone', tracker: 'feedback' } as never; }); }} className="w-full text-center text-sm font-bold text-muted mt-2 min-h-9">See all notes{today ? ` (${today} today)` : ''} →</button>
    </Sheet>
  );
}

function toMarkdown(items: FeedbackItem[]) {
  return `# Neurotica test notes (${new Date().toLocaleDateString()})\n\n` + items.map((f) =>
    `## [${f.type}] ${f.text.split('\n')[0].slice(0, 80)}\n- Status: ${f.status} · Priority: ${f.priority}\n- When: ${new Date(f.at).toLocaleString()}\n- Where: ${f.context.page} (${f.context.viewport}, ${f.context.theme}, build ${f.context.version})${f.photoId ? '\n- Has a screenshot (on device)' : ''}\n\n**Problem:** ${f.text}\n\n**Solution:** ${f.hasSolution === 'yes' ? f.solution ?? '(yes, not written down)' : f.hasSolution === 'no' ? 'None known' : 'Not sure'}\n`).join('\n');
}
function download(name: string, text: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** The dashboard (Settings → Test notes). */
export function FeedbackTracker() {
  const s = useApp(); const items = s.feedback ?? [];
  const [q, setQ] = useState(''); const [fType, setFType] = useState<string>(''); const [fStatus, setFStatus] = useState<string>('open');
  const shown = items.filter((f) => (!fType || f.type === fType) && (fStatus === 'all' || (fStatus === 'open' ? !['resolved', 'fixed'].includes(f.status) : f.status === fStatus)) && (!q || `${f.text} ${f.solution ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const set = (id: string, p: Partial<FeedbackItem>) => act((st: AppState) => { const f = st.feedback?.find((x) => x.id === id); if (f) Object.assign(f, p); });
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Test notes</span></h2>
      <p className="text-muted text-sm mt-1">Your bug and idea notes. They stay on this phone. Export them and send them to me when you want changes.</p>
      <Card className="mt-3 flex items-center justify-between">
        <div><div className="font-bold">Test mode</div><div className="text-xs text-muted">Shows the notepad button on every screen.</div></div>
        <button type="button" role="switch" aria-checked={s.settings.testMode !== false} onClick={() => act((st: AppState) => { st.settings.testMode = st.settings.testMode === false; })} className={cx('h-8 w-14 rounded-full border-2 relative', s.settings.testMode !== false ? 'bg-accent border-accent' : 'bg-surface2 border-line')}><span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', s.settings.testMode !== false ? 'left-7' : 'left-0.5')} /></button>
      </Card>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Button size="sm" disabled={!items.length} onClick={() => download(`neurotica-notes-${new Date().toISOString().slice(0, 10)}.md`, toMarkdown(shown), 'text/markdown')}>Export Markdown</Button>
        <Button size="sm" disabled={!items.length} onClick={() => download(`neurotica-notes-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(shown, null, 2), 'application/json')}>Export JSON</Button>
        <Button size="sm" className="col-span-2" disabled={!items.length} onClick={async () => { try { await navigator.clipboard.writeText(toMarkdown(shown)); toast('Copied. Paste it to Claude.', 'good'); } catch { toast('Couldn’t copy', 'bad'); } }}>Copy for Claude</Button>
      </div>
      <TeamNotes />
      <Section title={`On this phone: ${shown.length} note${shown.length === 1 ? '' : 's'}`}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search notes" className="w-full mb-2" />
        <div className="grid grid-cols-2 gap-2 mb-2">
          <select aria-label="Type" value={fType} onChange={(e) => setFType(e.target.value)}><option value="">All types</option>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select aria-label="Status" value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="open">Still open</option><option value="all">All</option>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </div>
        {shown.map((f) => <Note key={f.id} f={f} onSet={(p) => set(f.id, p)} onDelete={() => act((st: AppState) => { st.feedback = st.feedback?.filter((x) => x.id !== f.id); })} />)}
        {!shown.length && <p className="text-sm text-muted">{items.length ? 'Nothing matches.' : 'No notes yet. Tap the notepad button whenever something bugs you, or tell the assistant “note: …”.'}</p>}
      </Section>
    </div>
  );
}

function Note({ f, onSet, onDelete }: { f: FeedbackItem; onSet: (p: Partial<FeedbackItem>) => void; onDelete: () => void }) {
  const img = usePhoto(f.photoId);
  return (
    <Card className="mb-2 !p-3">
      <div className="text-xs font-bold text-muted">{TYPES.find((x) => x[0] === f.type)?.[1]} · {f.priority} · {new Date(f.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
      <p className="mt-1 whitespace-pre-line"><b>Problem:</b> {f.text}</p>
      {f.hasSolution && <p className="mt-1 whitespace-pre-line text-sm"><b>Solution:</b> {f.hasSolution === 'yes' ? f.solution ?? 'Yes (not written down)' : f.hasSolution === 'no' ? 'None known' : 'Not sure'}</p>}
      <div className="text-xs text-muted mt-1">{f.context.page} · {f.context.viewport}</div>
      {img && <img src={img} alt="Screenshot" className="mt-2 rounded-xl max-h-48" />}
      <div className="flex items-center gap-2 mt-2">
        <select aria-label="Status" value={f.status} onChange={(e) => onSet({ status: e.target.value as FeedbackItem['status'] })} className="!w-auto text-sm">{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button type="button" onClick={() => { if (confirm('Delete this note?')) onDelete(); }} className="text-xs font-bold text-bad ml-auto min-h-8">Delete</button>
      </div>
    </Card>
  );
}

const STATUS_LABEL = Object.fromEntries(STATUSES) as Record<FeedbackItem['status'], string>;

/** Signed-in testers see what they've sent and its status; the owner sees everyone's notes and triages them. */
function TeamNotes() {
  const a = useAuth(); const [admin, setAdmin] = useState(false); const [rows, setRows] = useState<Remote[] | null>(null); const [who, setWho] = useState(''); const [open, setOpen] = useState<string>('open'); const [err, setErr] = useState('');
  const load = async () => {
    if (!supabase || !a.session) return;
    await sendPendingNotes();
    const [{ data: isAdmin }, { data, error }] = await Promise.all([supabase.rpc('is_app_admin'), supabase.from('feedback_notes').select('*').order('created_at', { ascending: false }).limit(500)]);
    setAdmin(!!isAdmin); if (error) setErr('Couldn’t load notes. Check your connection.'); else { setErr(''); setRows(data as Remote[]); }
  };
  useEffect(() => { void load(); }, [a.session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!supabase) return null;
  if (!a.session) return <Card className="mt-3 !bg-surface2"><p className="text-sm">Testing with others? <b>Sign in</b> (Settings → Account) and your notes are sent to the app’s owner automatically, with your name on them.</p></Card>;
  const people = [...new Set((rows ?? []).map((r) => r.author ?? 'Tester'))];
  const list = (rows ?? []).filter((r) => (!who || (r.author ?? 'Tester') === who) && (open === 'all' || (open === 'open' ? !['fixed', 'resolved'].includes(r.status) : r.status === open)));
  const setStatus = async (id: string, status: FeedbackItem['status']) => { setRows((rs) => rs?.map((r) => (r.id === id ? { ...r, status } : r)) ?? null); const { error } = await supabase!.from('feedback_notes').update({ status }).eq('id', id); if (error) toast('Couldn’t update', 'bad'); };
  const md = () => `# Neurotica tester notes (${new Date().toLocaleDateString()})\n\n` + list.map((r) => `## [${r.type}] from ${r.author ?? 'Tester'}\n- Status: ${r.status} · Priority: ${r.priority} · ${new Date(r.created_at).toLocaleString()}\n- Where: ${r.context?.page ?? '?'} (${r.context?.viewport ?? ''})\n\n**Problem:** ${r.text}\n\n**Solution:** ${r.has_solution === 'yes' ? r.solution ?? '(yes)' : r.has_solution === 'no' ? 'None known' : 'Not sure'}\n`).join('\n');
  return (
    <Section title={admin ? `Everyone’s notes${rows ? ` (${rows.length})` : ''}` : 'Notes you’ve sent'}>
      {err && <p className="text-sm text-bad">{err}</p>}
      {admin && <div className="grid grid-cols-2 gap-2 mb-2">
        <select aria-label="Person" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{people.map((p) => <option key={p}>{p}</option>)}</select>
        <select aria-label="Status" value={open} onChange={(e) => setOpen(e.target.value)}><option value="open">Still open</option><option value="all">All</option>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <Button size="sm" className="col-span-2" disabled={!list.length} onClick={async () => { try { await navigator.clipboard.writeText(md()); toast('Copied. Paste it to Claude.', 'good'); } catch { toast('Couldn’t copy', 'bad'); } }}>Copy these for Claude</Button>
      </div>}
      {rows && !list.length && <p className="text-sm text-muted">{admin ? 'No notes here.' : 'Nothing sent yet. Notes you write while signed in are sent automatically.'}</p>}
      {list.map((r) => (
        <Card key={r.id} className="mb-2 !p-3">
          <div className="text-xs font-bold text-muted">{admin ? `${r.author ?? 'Tester'} · ` : ''}{TYPES.find((x) => x[0] === r.type)?.[1]} · {r.priority} · {new Date(r.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
          <p className="mt-1 whitespace-pre-line"><b>Problem:</b> {r.text}</p>
          {r.has_solution && <p className="mt-1 text-sm whitespace-pre-line"><b>Solution:</b> {r.has_solution === 'yes' ? r.solution ?? 'Yes' : r.has_solution === 'no' ? 'None known' : 'Not sure'}</p>}
          <div className="text-xs text-muted mt-1">{r.context?.page} · {r.context?.viewport}</div>
          {r.photo && <img src={r.photo} alt="Screenshot" className="mt-2 rounded-xl max-h-48" />}
          {admin ? <select aria-label="Status" value={r.status} onChange={(e) => void setStatus(r.id, e.target.value as FeedbackItem['status'])} className="!w-auto text-sm mt-2">{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            : <div className="text-xs font-bold mt-2">Status: {STATUS_LABEL[r.status]}</div>}
        </Card>
      ))}
      <button type="button" onClick={() => void load()} className="text-sm font-bold text-accent min-h-9">Refresh</button>
    </Section>
  );
}
