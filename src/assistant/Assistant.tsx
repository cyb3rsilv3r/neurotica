// The assistant button + chat panel. Everything it saves goes through
// the same store as the trackers; this file is only presentation.
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Dial, Preview } from '../personal/ui';
import type { Level } from '../personal';
import { MessageCircleHeart, Send, X, Undo2, Mic, Check, ArrowRight, ListTree, BookOpen, ChevronDown } from 'lucide-react';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { MANUAL, SECTIONS, type Topic } from './manual';
import { cx } from '../ui/kit';
import { useNow } from '../store/store';
import * as E from './engine';
import * as Q from './actions';
import { savePhoto } from '../services/photos';

const useAssistant = () => useSyncExternalStore(E.subscribe, E.snapshot);

export function AssistantButton() {
  const [open, setOpen] = useState(false);
  useNow(60_000);
  const due = E.checkInDue();
  const home = useApp().route.view === 'home'; // lift above the room's area tabs
  useEffect(() => {
    const o = () => setOpen(true);
    const c = () => setOpen(false);
    window.addEventListener('neurotica:open-assistant', o);
    window.addEventListener('neurotica:close-assistant', c);
    // First run: open straight into the chat setup.
    let first = false; try { first = localStorage.getItem('neurotica.startSetup') === '1'; if (first) localStorage.removeItem('neurotica.startSetup'); } catch { /* */ }
    if (first) { setOpen(true); setTimeout(() => { void E.beginSetup(); }, 300); }
    return () => { window.removeEventListener('neurotica:open-assistant', o); window.removeEventListener('neurotica:close-assistant', c); };
  }, []);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={due ? `Assistant: ${due} check-in ready` : 'Open assistant'}
        className={cx('asst-btn fixed z-40 right-3 mb-[env(safe-area-inset-bottom)]', home ? 'bottom-[4.25rem]' : 'bottom-3') + ' h-12 w-12 rounded-full bg-accent text-accentInk shadow-cozy grid place-items-center active:scale-95 transition'}>
        <MessageCircleHeart size={24} />
        {due && <span className="absolute -top-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-bad border-2 border-bg" aria-hidden />}
      </button>
      {open && <Panel onClose={() => setOpen(false)} />}
    </>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const a = useAssistant();
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  // Prefill the message box when a question already has an answer (e.g. editing your name).
  useEffect(() => { if (a.pending?.kind === 'text' && a.pending.value) setText(a.pending.value); }, [a.pending]);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { E.greet(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [a.messages.length, a.pending]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const submit = () => { const v = text; setText(''); void E.send(v); input.current?.focus(); };
  const due = E.checkInDue();

  return (
    <CloseCtx.Provider value={onClose}>
    <div className="fixed inset-0 z-[65] flex flex-col bg-bg/60 backdrop-blur-sm sm:items-start sm:justify-end sm:p-4" role="dialog" aria-label="Assistant">
      <div className="relative flex flex-col bg-bg h-full sm:h-[min(720px,90vh)] w-full sm:max-w-md sm:rounded-3xl sm:border-2 sm:border-line shadow-cozy overflow-hidden">
        <header className="flex items-center gap-2 px-4 py-3 border-b-2 border-line safe-top">
          <MessageCircleHeart size={22} className="text-accent" />
          <div className="flex-1"><div className="font-display font-semibold leading-tight">Neura</div><div className="text-xs text-muted">Works offline · nothing leaves your device</div></div>
          <button type="button" onClick={onClose} aria-label="Close assistant" className="h-11 w-11 grid place-items-center rounded-full hover:bg-surface2"><X size={20} /></button>
        </header>

        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2" aria-live="polite">
          {a.messages.map((m) => <Bubble key={m.id} m={m} />)}
          {a.pending && <AskBox ask={a.pending} guided={a.mode !== 'idle'} />}
          <div ref={end} />
        </div>

        {!a.pending && a.mode === 'idle' && (
          <div className="flex gap-1.5 overflow-x-auto px-3 pb-2">
            {[
              { l: due === 'morning' ? '☀️ Morning check-in •' : '☀️ Morning check-in', f: E.startMorning },
              { l: due === 'night' ? '🌙 Night check-in •' : '🌙 Night check-in', f: E.startNight },
              { l: '🧠 Brain dump', f: E.startDump },
              { l: '📋 What’s left?', f: () => E.whatsLeft() },
              { l: '🎯 Where do I start?', f: E.pickTop3 },
              { l: '📖 Manual', f: E.openManual },
              { l: '❔ What can you do?', f: () => void E.send('help') },
            ].map((x) => <button key={x.l} type="button" onClick={() => void x.f()} className="shrink-0 rounded-full border-2 border-line bg-surface px-3 min-h-10 text-sm font-semibold whitespace-nowrap">{x.l}</button>)}
          </div>
        )}
        {a.mode !== 'idle' && !a.pending && <div className="px-3 pb-2 text-xs text-muted">Working…</div>}

        <form className="flex items-end gap-2 border-t-2 border-line px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <button type="button" onClick={() => setMenu(true)} aria-label="Everything Neura can do" className="h-11 w-11 shrink-0 rounded-full border-2 border-accent text-accent grid place-items-center text-2xl leading-none font-light">＋</button>
          <label className="sr-only" htmlFor="asst-in">Message</label>
          <textarea id="asst-in" ref={input} rows={1} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
            placeholder={a.pending?.kind === 'text' || a.pending?.kind === 'number' ? (a.pending.placeholder ?? 'Type your answer…') : 'Tell me what you did or need to do…'}
            className="flex-1 resize-none rounded-2xl border-2 border-line bg-surface px-3 py-2.5 text-base max-h-32" />
          <button type="submit" disabled={!text.trim()} aria-label="Send" className="h-11 w-11 shrink-0 rounded-full bg-accent text-accentInk grid place-items-center disabled:opacity-40"><Send size={18} /></button>
        </form>
        <p className="px-4 pb-2 -mt-1 text-[11px] text-muted flex items-center gap-1"><Mic size={11} /> Type, talk, or tap ＋. Say “undo” to take back the last change.</p>
        {menu && <QuickMenu onClose={() => setMenu(false)} onLeave={onClose} />}
      </div>
    </div>
    </CloseCtx.Provider>
  );
}

function Bubble({ m }: { m: E.Msg }) {
  if (m.card) return <CardView card={m.card} />;
  return (
    <div className={cx('max-w-[85%] rounded-2xl px-3.5 py-2 whitespace-pre-line text-[15px]', m.from === 'me' ? 'ml-auto bg-accent text-accentInk rounded-br-md' : 'bg-surface border-2 border-line rounded-bl-md')}>{m.text}</div>
  );
}

function CardView({ card }: { card: E.Card }) {
  const [, force] = useState(0);
  if (card.kind === 'receipt') return (
    <div className="rounded-2xl border-2 border-line bg-surface2 p-2.5 space-y-1.5 max-w-[92%]">
      <div className="text-[11px] font-bold uppercase tracking-wide text-muted">Saved</div>
      {card.lines.map((l) => (
        <div key={l.id} className={cx('flex items-start gap-2 text-sm', l.undone && 'opacity-50 line-through')}>
          <span className="flex-1 whitespace-pre-line">{l.text}</span>
          {l.undo && !l.undone && <button type="button" onClick={() => { E.undoLine(l); force((x) => x + 1); }} className="shrink-0 text-xs font-semibold text-accent underline flex items-center gap-1 min-h-8"><Undo2 size={12} /> Undo</button>}
        </div>
      ))}
    </div>
  );
  if (card.kind === 'agenda') return (
    <div className="rounded-2xl border-2 border-line bg-surface p-2.5 max-w-[92%]">
      <div className="font-semibold text-sm mb-1">{card.title}</div>
      {card.entries.slice(0, 12).map((e) => (
        <div key={e.key} className="flex items-center gap-2 text-sm py-0.5"><span aria-hidden>{e.icon}</span><span className="flex-1">{e.title}</span>{e.overdue ? <span className="text-xs text-bad font-semibold">overdue</span> : e.time && <span className="text-xs text-muted whitespace-nowrap">{e.time}</span>}</div>
      ))}
      {card.entries.length > 12 && <div className="text-xs text-muted">+ {card.entries.length - 12} more</div>}
    </div>
  );
  if (card.kind === 'help') return <div className="space-y-2 max-w-[94%]">{card.topics.map((t) => <TopicCard key={t.id} t={t} />)}</div>;
  if (card.kind === 'manual') return <ManualCard />;
  if (card.kind === 'review') return <ReviewCard card={card} />;
  if (card.kind === 'suggest') return (
    <div className="rounded-2xl border-2 border-line bg-surface p-2.5 max-w-[94%]">
      <div className="text-sm whitespace-pre-line">{card.text}</div>
      {!card.picked && <div className="flex flex-wrap gap-1.5 mt-2">{card.options.map((o) => (
        <button key={o.value + o.label} type="button" onClick={() => void E.pickSuggestion(card, o.value)}
          className={cx('rounded-full border-2 px-3 min-h-9 text-xs font-bold', o.value.startsWith('__') ? 'border-line text-muted' : 'border-accent text-accent')}>{o.label}</button>))}</div>}
    </div>
  );
  return (
    <div className="rounded-2xl border-2 border-line bg-surface p-2 max-w-[96%] space-y-1">
      {card.entries.map((e) => <Nudge key={e.key} e={e} />)}
    </div>
  );
}

const CHOICES: { v: E.Choice; label: string }[] = [{ v: 'todo', label: '📝 To-do' }, { v: 'note', label: '🗒️ Note' }, { v: 'skip', label: 'Skip' }];

/** "Here's what I heard": fix the type or wording of each line before anything saves. */
function ReviewCard({ card }: { card: Extract<E.Card, { kind: 'review' }> }) {
  const [rows, setRows] = useState(card.rows);
  const set = (id: string, x: Partial<E.ReviewRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...x } : r)));
  const n = rows.filter((r) => r.choice !== 'skip' && r.text.trim()).length;
  if (card.state !== 'open') return (
    <div className="rounded-2xl border-2 border-line bg-surface2 p-2.5 max-w-[92%] text-sm text-muted">
      {card.state === 'saved' ? `Saved ${n} of ${rows.length}.` : 'Cancelled. Nothing saved.'}
    </div>
  );
  return (
    <div className="rounded-2xl border-2 border-accent/40 bg-surface p-2.5 max-w-[96%]">
      <div className="text-sm font-bold">Here’s what I heard</div>
      <div className="text-xs text-muted mb-2">Tap to change what each one is, or edit the words. Nothing’s saved yet.</div>
      <div className="space-y-2.5">
        {rows.map((r) => (
          <div key={r.id} className={cx('rounded-xl border-2 border-line p-2', r.choice === 'skip' && 'opacity-60')}>
            <input value={r.text} onChange={(e) => set(r.id, { text: e.target.value })} aria-label="What to save" className={cx('w-full bg-transparent text-[15px] font-semibold outline-none border-0 p-0', r.choice === 'skip' && 'line-through')} />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {[...(r.auto ? [{ v: 'auto' as E.Choice, label: r.auto.label }] : []), ...CHOICES].map((c) => (
                <button key={c.v} type="button" aria-pressed={r.choice === c.v} onClick={() => set(r.id, { choice: c.v })}
                  className={cx('rounded-full px-2.5 min-h-8 text-xs font-bold border-2', r.choice === c.v ? 'bg-accent text-accentInk border-accent' : 'border-line text-muted')}>{c.label}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-2 mt-3">
        <button type="button" disabled={!n} onClick={() => void E.saveReview(card, rows)} className="rounded-xl bg-accent text-accentInk font-bold min-h-11 disabled:opacity-50">{n ? `Save ${n}` : 'Nothing to save'}</button>
        <button type="button" onClick={() => E.cancelReview(card)} className="rounded-xl border-2 border-line font-bold min-h-11 px-4">Cancel</button>
      </div>
    </div>
  );
}

const CloseCtx = createContext<() => void>(() => {});

function TopicCard({ t }: { t: Topic }) {
  const close = useContext(CloseCtx);
  return (
    <div className="rounded-2xl border-2 border-line bg-surface p-3">
      <div className="text-[11px] font-bold uppercase tracking-wide text-muted">{t.section}</div>
      <div className="font-display text-lg leading-tight">{t.title}</div>
      <p className="text-sm mt-1">{t.body}</p>
      {t.go && <button type="button" onClick={() => { act(A.go, t.go!.route); close(); }} className="mt-2 rounded-full bg-accent text-accentInk px-3.5 min-h-10 text-sm font-bold inline-flex items-center gap-1.5">{t.go.label} <ArrowRight size={14} /></button>}
    </div>
  );
}

/** The whole manual, by section. Tapping a topic opens it in the chat. */
function ManualCard() {
  const [open, setOpen] = useState<string | null>(SECTIONS[0]);
  return (
    <div className="rounded-2xl border-2 border-line bg-surface p-2 max-w-[94%]">
      <div className="flex items-center gap-2 px-1.5 pt-1 pb-2"><BookOpen size={18} className="text-accent" /><span className="font-display text-lg">Neurotica manual</span></div>
      {SECTIONS.map((sec) => (
        <div key={sec} className="border-t-2 border-line/60">
          <button type="button" aria-expanded={open === sec} onClick={() => setOpen(open === sec ? null : sec)} className="w-full flex items-center justify-between px-1.5 min-h-11 font-bold text-sm">{sec}<ChevronDown size={16} className={cx('transition', open === sec && 'rotate-180')} /></button>
          {open === sec && <div className="pb-2 flex flex-wrap gap-1.5 px-1">{MANUAL.filter((t) => t.section === sec).map((t) => <button key={t.id} type="button" onClick={() => E.showTopic(t)} className="rounded-full border-2 border-line bg-bg px-3 min-h-9 text-sm font-semibold">{t.title}</button>)}</div>}
        </div>
      ))}
    </div>
  );
}

function Nudge({ e }: { e: { key: string; title: string; icon: string; overdue?: boolean; taskId?: string } }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <div className="flex items-center gap-1.5 text-sm rounded-xl px-1.5 py-1">
      <span aria-hidden>{e.icon}</span>
      <span className="flex-1 min-w-0">{e.title}{e.overdue && <span className="text-xs text-bad font-semibold ml-1">overdue</span>}</span>
      <button type="button" aria-label={`Done: ${e.title}`} onClick={() => { E.nudgeDone(e.key, e.title); setGone(true); }} className="h-9 w-9 grid place-items-center rounded-full bg-accent/15 text-accent"><Check size={16} /></button>
      {e.taskId && <button type="button" aria-label={`Move ${e.title} to tomorrow`} onClick={() => { E.nudgeTomorrow(e.key); setGone(true); }} className="h-9 w-9 grid place-items-center rounded-full bg-surface2"><ArrowRight size={16} /></button>}
      {e.taskId && <button type="button" aria-label={`Break ${e.title} into steps`} onClick={() => E.nudgeBreakdown(e.taskId!)} className="h-9 w-9 grid place-items-center rounded-full bg-surface2"><ListTree size={16} /></button>}
    </div>
  );
}

function PhotoAsk({ skip }: { skip?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap gap-1.5 pl-1">
      <label className="rounded-full border-2 border-accent bg-surface px-3 min-h-10 text-sm font-semibold flex items-center cursor-pointer">{busy ? 'Saving…' : '📷 Add a photo'}
        <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); const id = await savePhoto(f); setBusy(false); E.answer(id, '📷 Photo added'); }} /></label>
      <button type="button" onClick={() => E.answer(null, skip ?? 'No photo')} className="rounded-full border-2 border-line text-muted px-3 min-h-10 text-sm font-semibold">{skip ?? 'No photo'}</button>
    </div>
  );
}
function EditAsk({ ask }: { ask: Extract<E.Ask, { kind: 'edit' }> }) {
  const [v, setV] = useState(ask.value);
  useEffect(() => setV(ask.value), [ask]);
  return (
    <div className="pl-1">
      <textarea value={v} onChange={(e) => setV(e.target.value)} rows={Math.min(10, v.split('\n').length + 1)} className="w-full text-sm" aria-label="Edit before saving" />
      <div className="flex gap-2 mt-1.5">
        <button type="button" onClick={() => E.answer(v, 'Saved ✓')} className="rounded-full bg-accent text-accentInk px-4 min-h-10 text-sm font-bold">{ask.saveLabel ?? 'Save'}</button>
        <button type="button" onClick={() => E.answer(null, 'Don’t save')} className="rounded-full border-2 border-line text-muted px-3 min-h-10 text-sm font-semibold">Don’t save</button>
      </div>
    </div>
  );
}

function DialAsk({ start }: { start: number }) {
  const [v, setV] = useState(start as Level);
  const [prev, setPrev] = useState('tasks');
  return (
    <div className="pl-1 pr-1 space-y-2">
      <div className="rounded-3xl border-2 border-line bg-surface p-3"><Dial value={v} onChange={setV} /></div>
      <div className="flex gap-1.5 flex-wrap">{[['tasks', '✅ Tasks'], ['skincare', '🧴 Skincare'], ['wardrobe', '👚 Wardrobe']].map(([id, l]) => <button key={id} type="button" onClick={() => setPrev(id)} className={cx('rounded-full border-2 px-3 min-h-9 text-xs font-semibold', prev === id ? 'border-accent bg-accent/10' : 'border-line bg-surface')}>{l}</button>)}</div>
      <Preview moduleId={prev} level={v} />
      <button type="button" onClick={() => E.answer(String(v), `Level ${v}`)} className="rounded-full bg-accent text-accentInk px-4 min-h-10 text-sm font-bold">That’s me ♡</button>
    </div>
  );
}

/** Back, Save for later, Progress, Do something else: only the ones this question offers. */
function Controls({ ask, guided }: { ask: E.Ask; guided: boolean }) {
  const list = [...(ask.controls ?? [])];
  if (guided && !list.includes('other')) list.push('other');
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 pl-1 pt-1.5">
      {list.map((c) => <button key={c} type="button" onClick={() => E.control(c)} className="rounded-full border border-line px-2.5 min-h-8 text-xs font-semibold text-muted hover:bg-surface2">{E.CTL_LABEL[c]}</button>)}
    </div>
  );
}

function AskBox({ ask, guided }: { ask: E.Ask; guided: boolean }) {
  return <div><AskInner ask={ask} /><Controls ask={ask} guided={guided} /></div>;
}

function AskInner({ ask }: { ask: E.Ask }) {
  const [sel, setSel] = useState<string[]>(ask.kind === 'multi' ? ask.selected ?? [] : []);
  useEffect(() => setSel(ask.kind === 'multi' ? ask.selected ?? [] : []), [ask]);
  const chip = 'rounded-full border-2 px-3 min-h-10 text-sm font-semibold transition';
  if (ask.kind === 'choice') return (
    <div className="flex flex-wrap gap-1.5 pl-1">
      {ask.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={ask.current === o.value} onClick={() => E.answer(o.value, o.label)} className={cx(chip, ask.current === o.value ? 'border-accent bg-accent text-accentInk' : 'border-accent bg-surface', 'flex items-center gap-1.5')}>
          {o.color && <span className="h-4 w-4 rounded-full border border-line" style={{ background: o.color }} aria-hidden />}{ask.current === o.value && '✓ '}{o.label}
        </button>
      ))}
      {!ask.options.some((o) => ['skip', 'no', 'none', 'leave'].includes(o.value)) && <button type="button" onClick={() => E.answer(null, 'Skip')} className={cx(chip, 'border-line text-muted')}>Skip</button>}
    </div>
  );
  if (ask.kind === 'multi') return (
    <div className="pl-1">
      <div className="flex flex-wrap gap-1.5">
        {ask.options.map((o) => {
          const on = sel.includes(o.value);
          return <button key={o.value} type="button" aria-pressed={on} onClick={() => setSel(on ? sel.filter((x) => x !== o.value) : [...sel, o.value])} className={cx(chip, on ? 'bg-accent text-accentInk border-accent' : 'bg-surface border-line')}>{on && '✓ '}{o.label}{o.hint && <span className="opacity-70 font-normal"> · {o.hint}</span>}</button>;
        })}
      </div>
      <div className="flex gap-2 mt-3 pt-2.5 border-t border-dashed border-line items-center">
        <button type="button" onClick={() => E.answer(sel)} className="rounded-full bg-good text-surface px-4 min-h-10 text-sm font-extrabold flex items-center gap-1.5 shadow-[0_3px_0_rgb(var(--ink)/.25)] active:translate-y-0.5 active:shadow-none ring-2 ring-good/30 ring-offset-2 ring-offset-bg"><Check size={16} strokeWidth={3} aria-hidden />{ask.doneLabel ?? 'Done'}{sel.length ? ` (${sel.length})` : ''}</button>
        <button type="button" onClick={() => E.answer([], 'None of these')} className={cx(chip, 'border-line text-muted')}>None</button>
      </div>
    </div>
  );
  if (ask.kind === 'photo') return <PhotoAsk skip={ask.skipLabel} />;
  if (ask.kind === 'edit') return <EditAsk ask={ask} />;
  if (ask.kind === 'dial') return <DialAsk start={ask.value} />;
  return (
    <div className="pl-1"><button type="button" onClick={() => E.answer(null, ask.skipLabel ?? 'Skip')} className={cx(chip, 'border-line text-muted')}>{ask.skipLabel ?? 'Skip'}</button></div>
  );
}

/** The ＋ menu: everything Neura can do, by area, with recents and favourites. */
function QuickMenu({ onClose, onLeave }: { onClose: () => void; onLeave: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [, force] = useState(0);
  const fav = Q.favourites();
  const favs = fav.map(Q.findAction).filter(Boolean) as Q.Action[];
  const rec = Q.recents().filter((x) => !fav.includes(x.id)).slice(0, 4);
  const hits = q.trim() ? Q.MENU.flatMap((g) => g.actions).filter((x) => x.label.toLowerCase().includes(q.trim().toLowerCase())) : [];
  const run = (x: Q.Action) => { onClose(); void Q.runAction(x, onLeave); };
  const Row = ({ x }: { x: Q.Action }) => (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => run(x)} className="flex-1 flex items-center gap-2.5 rounded-2xl px-3 min-h-11 text-left text-sm font-semibold hover:bg-surface2"><span aria-hidden className="w-6 text-center">{x.icon}</span>{x.label}</button>
      <button type="button" aria-label={fav.includes(x.id) ? `Unstar ${x.label}` : `Star ${x.label}`} onClick={() => { Q.toggleFav(x.id); force((n) => n + 1); }} className={cx('h-9 w-9 grid place-items-center rounded-full text-base', fav.includes(x.id) ? 'text-accent' : 'text-muted/50')}>{fav.includes(x.id) ? '★' : '☆'}</button>
    </div>
  );
  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/30" onClick={onClose}>
      <div role="dialog" aria-label="Everything Neura can do" className="max-h-[85%] overflow-y-auto rounded-t-3xl border-t-2 border-line bg-bg px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line" />
        <div className="flex items-center gap-2 mb-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search actions" aria-label="Search actions" className="flex-1 rounded-2xl border-2 border-line bg-surface px-3 min-h-11 text-base" />
          <button type="button" onClick={onClose} aria-label="Close menu" className="h-11 w-11 grid place-items-center rounded-full hover:bg-surface2"><X size={20} /></button>
        </div>
        {q.trim() ? (hits.length ? hits.map((x) => <Row key={x.id} x={x} />) : <p className="text-sm text-muted px-3 py-2">Nothing matches. You can also just type it to me.</p>) : (
          <>
            {favs.length > 0 && <div className="mb-1"><div className="px-3 pt-1 text-xs font-bold text-muted uppercase tracking-wide">★ Favourites</div>{favs.map((x) => <Row key={x.id} x={x} />)}</div>}
            {rec.length > 0 && <div className="mb-1"><div className="px-3 pt-1 text-xs font-bold text-muted uppercase tracking-wide">Recent</div>{rec.map((x) => <Row key={x.id} x={x} />)}</div>}
            {Q.MENU.map((g) => (
              <div key={g.id} className="border-t border-line/60">
                <button type="button" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)} className="w-full flex items-center gap-2.5 px-3 min-h-12 text-left font-bold"><span aria-hidden className="w-6 text-center">{g.icon}</span><span className="flex-1">{g.label}</span><ChevronDown size={18} className={cx('transition', open === g.id && 'rotate-180')} /></button>
                {open === g.id && <div className="pb-2">{g.actions.map((x) => <Row key={x.id} x={x} />)}</div>}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
