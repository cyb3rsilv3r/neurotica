// Inbox (Todoist-style): categorised, colour-coded sections.
// Shopping & Wishlist render the Wallet's own lists (same records).
import { useState } from 'react';
import { ChevronDown, Plus, Settings2, ShoppingCart, Trash2, ArrowUp, ArrowDown, EyeOff, Eye } from 'lucide-react';
import { act, now as clock, useApp } from '../store/store';
import * as A from '../core/actions';
import { dateKey } from '../core/time';
import { uid } from '../core/ids';
import { Button, Field, Sheet, askConfirm, cx } from '../ui/kit';
import { ColorPicker, EmojiPicker } from '../ui/forms';
import type { AppState, PlannerSection } from '../core/types';
import { inboxFor, moveToSection, sections, type Item } from './model';
import { useDropTarget, useDrag } from './dnd';
import { ItemRow, QuickAdd, undoToast } from './parts';

export function InboxPanel({ accent, onOpen, compact, from = 'inbox' }: { accent: string; onOpen: (i: Item) => void; compact?: boolean; from?: 'inbox' | 'drawer' }) {
  const s = useApp(); const today = dateKey(clock());
  const groups = inboxFor(s, today);
  const [quickSection, setQuickSection] = useState('inbox');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(`sd.col.${from}`) ?? '{}'); } catch { return {}; } });
  const toggle = (id: string) => { const n = { ...collapsed, [id]: !collapsed[id] }; setCollapsed(n); try { localStorage.setItem(`sd.col.${from}`, JSON.stringify(n)); } catch { /* private mode */ } };
  const [editing, setEditing] = useState(false);
  const list = sections(s).filter((x) => !x.hidden);

  return (
    <div className={cx(compact ? 'space-y-1.5 p-1' : 'space-y-3 px-3 pt-3 pb-28')}>
      {!compact && <QuickAdd sectionId={quickSection} onSection={setQuickSection} accent={accent} />}
      {list.map((sec) => {
        if (sec.builtin === 'shopping') return <ShoppingSection key={sec.id} sec={sec} open={!collapsed[sec.id]} onToggle={() => toggle(sec.id)} compact={compact} />;
        if (sec.builtin === 'wishlist') return compact ? null : <WishSection key={sec.id} sec={sec} open={!collapsed[sec.id]} onToggle={() => toggle(sec.id)} />;
        const items = groups.get(sec.id) ?? [];
        if (compact && !items.length) return null;
        return (
          <SectionBlock key={sec.id} sec={sec} count={items.length} open={!collapsed[sec.id]} onToggle={() => toggle(sec.id)} dropId={`${from}-sec:${sec.id}`} droppable={!['bills'].includes(sec.builtin ?? '')} compact={compact}>
            {items.length ? items.map((i) => <ItemRow key={i.key + (i.date ?? '')} item={i} from={from} onOpen={onOpen} compact={compact} showDate swipe />) : <p className="text-sm text-muted px-2 py-1">{sec.builtin === 'inbox' ? 'Nothing here. Add something above.' : 'Empty. Drag tasks here to file them.'}</p>}
          </SectionBlock>
        );
      })}
      {!compact && <Button block variant="ghost" onClick={() => setEditing(true)}><Settings2 size={16} /> Edit sections</Button>}
      <SectionsEditor open={editing} onClose={() => setEditing(false)} />
    </div>
  );
}

function SectionBlock({ sec, count, open, onToggle, dropId, droppable, compact, children }: { sec: PlannerSection; count: number; open: boolean; onToggle: () => void; dropId: string; droppable: boolean; compact?: boolean; children: React.ReactNode }) {
  const drag = useDrag();
  const [hot, setHot] = useState(false);
  useDropTarget(dropId, {
    accepts: (p) => droppable && (p.item.kind === 'task' || (p.item.kind === 'event' && ['appointments', 'outings'].includes(sec.builtin ?? ''))),
    hover: () => setHot(true), leave: () => setHot(false),
    drop: (p) => { setHot(false); const undo = moveToSection(p.item, sec.id); return { undo, label: `Moved “${p.item.title}” to ${sec.name}` }; },
  });
  return (
    <section data-drop={dropId} className={cx('transition-colors', compact ? 'rounded-xl border' : 'rounded-3xl border-2', hot && drag.payload ? 'ring-4' : '')} style={{ borderColor: sec.color + '55', background: hot && drag.payload ? sec.color + '22' : sec.color + '0d', ['--tw-ring-color' as string]: sec.color + '66' }}>
      <button type="button" onClick={onToggle} aria-expanded={open} className={cx('w-full flex items-center text-left', compact ? 'gap-1.5 px-1.5 py-1 min-h-8' : 'gap-2 px-3.5 py-2.5')}>
        {!compact && <span className="h-3 w-3 rounded-full shrink-0" style={{ background: sec.color }} aria-hidden />}
        <span className={cx('font-display font-semibold flex-1 min-w-0 break-words', compact && 'text-[12.5px]')}>{sec.icon} {sec.name}</span>
        {count > 0 && <span className="text-xs font-bold rounded-full px-2 py-0.5 text-white" style={{ background: sec.color }}>{count}</span>}
        <ChevronDown size={18} className={cx('text-muted transition', !open && '-rotate-90')} />
      </button>
      {open && <div className={cx(compact ? 'space-y-1 px-0.5 pb-0.5' : 'space-y-1.5 px-2 pb-2')}>{children}</div>}
    </section>
  );
}

// ── Shopping: the Wallet's list, not a copy ─────────────────
function ShoppingSection({ sec, open, onToggle, compact }: { sec: PlannerSection; open: boolean; onToggle: () => void; compact?: boolean }) {
  const s = useApp(); const [name, setName] = useState('');
  const list = s.shopping[0];
  const items = list?.items ?? [];
  const left = items.filter((x) => !x.checked);
  const setItems = (next: typeof items) => list && act(A.updateShopping, list.id, next);
  const add = () => {
    const n = name.trim(); if (!n) return;
    const item = { id: uid('it'), name: n[0].toUpperCase() + n.slice(1), qty: 1, price: 0, checked: false, category: 'Groceries' };
    if (list) setItems([...items, item]); else act((st: AppState) => { st.shopping.push({ id: uid('sh'), name: 'Shopping', items: [item] }); });
    setName('');
  };
  if (compact && !left.length) return null;
  return (
    <SectionBlock sec={sec} count={left.length} open={open} onToggle={onToggle} dropId="noop-shop" droppable={false} compact={compact}>
      {items.map((it) => (
        <label key={it.id} className="flex items-center gap-2.5 rounded-2xl bg-surface border-2 border-line px-3 min-h-11" style={{ borderLeft: `6px solid ${sec.color}` }}>
          <input type="checkbox" className="h-5 w-5" checked={it.checked} onChange={() => setItems(items.map((x) => (x.id === it.id ? { ...x, checked: !x.checked } : x)))} />
          <span className={cx('flex-1 text-[15px]', it.checked && 'line-through text-muted')}>{it.name}{it.qty > 1 && <span className="text-muted"> ×{it.qty}</span>}</span>
        </label>
      ))}
      {!compact && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add to shopping list" aria-label="Add to shopping list" className="flex-1" />
          <Button type="submit" size="sm" disabled={!name.trim()}><Plus size={16} /></Button>
        </form>
      )}
      {!compact && <p className="text-[11px] text-muted px-1">Same list as the safe and shopping bag. Checking out there logs the spend.</p>}
    </SectionBlock>
  );
}

function WishSection({ sec, open, onToggle }: { sec: PlannerSection; open: boolean; onToggle: () => void }) {
  const s = useApp();
  const items = s.wishlist.filter((w) => !w.bought);
  return (
    <SectionBlock sec={sec} count={items.length} open={open} onToggle={onToggle} dropId="noop-wish" droppable={false}>
      {items.length ? items.map((w) => (
        <div key={w.id} className="flex items-center gap-2.5 rounded-2xl bg-surface border-2 border-line px-3 min-h-11" style={{ borderLeft: `6px solid ${sec.color}` }}>
          <span className="flex-1 text-[15px]">{w.name}{w.price ? <span className="text-muted"> · ${w.price}</span> : null}</span>
          <button type="button" onClick={() => { act(A.wishToShopping, w.id); undoToast(`“${w.name}” added to shopping`, () => act((st: AppState) => { const l = st.shopping[0]; if (l) l.items = l.items.filter((x) => x.name !== w.name || x.checked); const x = st.wishlist.find((y) => y.id === w.id); if (x) x.bought = false; })); }} className="text-xs font-bold rounded-full px-2.5 min-h-8 border-2 flex items-center gap-1" style={{ borderColor: sec.color, color: sec.color }}><ShoppingCart size={13} /> To list</button>
        </div>
      )) : <p className="text-sm text-muted px-2 py-1">Nothing on your wishlist. Add things in the shopping bag → Wishlist.</p>}
    </SectionBlock>
  );
}

// ── manage sections ─────────────────────────────────────────
function SectionsEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp();
  const list = sections(s);
  const edit = (id: string, p: Partial<PlannerSection>) => act((st: AppState) => { const x = st.plannerSections.find((y) => y.id === id); if (x) Object.assign(x, p); });
  const move = (id: string, d: number) => act((st: AppState) => { const i = st.plannerSections.findIndex((y) => y.id === id); const j = i + d; if (i < 0 || j < 0 || j >= st.plannerSections.length) return; const [x] = st.plannerSections.splice(i, 1); st.plannerSections.splice(j, 0, x); });
  const del = (sec: PlannerSection) => askConfirm(`Delete “${sec.name}”? Its tasks move to Inbox. Nothing else is deleted.`, () => act((st: AppState) => {
    st.plannerSections = st.plannerSections.filter((y) => y.id !== sec.id);
    for (const t of st.tasks) if (t.sectionId === sec.id) delete t.sectionId;
    for (const e of st.events) if (e.sectionId === sec.id) delete e.sectionId;
  }));
  const add = () => act((st: AppState) => { st.plannerSections.splice(Math.max(1, st.plannerSections.findIndex((x) => x.builtin === 'appointments')), 0, { id: uid('sec'), name: 'New section', color: '#9d8bd1', icon: '📌' }); });
  return (
    <Sheet open={open} onClose={onClose} title="Sections">
      <div className="space-y-2">
        {list.map((sec, i) => (
          <details key={sec.id} className="rounded-2xl border-2 border-line" style={{ borderLeft: `6px solid ${sec.color}` }}>
            <summary className="flex items-center gap-2 px-3 min-h-12 cursor-pointer">
              <span className="flex-1 font-semibold">{sec.icon} {sec.name}{sec.builtin && sec.builtin !== 'inbox' && <span className="text-xs text-muted font-normal"> · built-in</span>}</span>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={(e) => { e.preventDefault(); move(sec.id, -1); }} className="h-9 w-9 grid place-items-center"><ArrowUp size={16} /></button>
              <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={(e) => { e.preventDefault(); move(sec.id, 1); }} className="h-9 w-9 grid place-items-center"><ArrowDown size={16} /></button>
            </summary>
            <div className="p-3 pt-0 space-y-2">
              <Field label="Name"><input value={sec.name} onChange={(e) => edit(sec.id, { name: e.target.value })} /></Field>
              <Field label="Colour"><ColorPicker value={sec.color} onChange={(c) => edit(sec.id, { color: c })} /></Field>
              <Field label="Icon"><EmojiPicker value={sec.icon} onChange={(c) => edit(sec.id, { icon: c })} /></Field>
              <div className="flex gap-2">
                {sec.builtin !== 'inbox' && <Button size="sm" variant="ghost" onClick={() => edit(sec.id, { hidden: !sec.hidden })}>{sec.hidden ? <><Eye size={14} /> Show</> : <><EyeOff size={14} /> Hide</>}</Button>}
                {!sec.builtin && <Button size="sm" variant="ghost" onClick={() => del(sec)}><Trash2 size={14} /> Delete</Button>}
              </div>
            </div>
          </details>
        ))}
        <Button block onClick={add}><Plus size={16} /> New section</Button>
      </div>
    </Sheet>
  );
}
