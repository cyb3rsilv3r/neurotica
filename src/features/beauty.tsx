// Mirror → Beauty & Hygiene: product inventory, hygiene, skin diary.
// (Skincare routines are the shared Routine model, so they tick off
// everywhere: timeline, check-ins, habits.) Hygiene items are Habits
// tagged area 'hygiene', so they show under Habits too, never twice.
import { useMemo, useState } from 'react';
import { Camera, Columns2, ShoppingCart, X } from 'lucide-react';
import type { AppState, Habit, PhotoEntry, Product } from '../core/types';
import { act, toast, useApp } from '../store/store';
import * as A from '../core/actions';
import { agendaFor } from '../core/agenda';
import { describeRec, occursOn } from '../core/schedule';
import { productExpiry } from '../core/derive';
import { addDays, fmtDate, fmtTime, relDay } from '../core/time';
import { uid } from '../core/ids';
import { deletePhoto } from '../services/photos';
import { Badge, Button, Card, CheckCircle, Empty, Photo, Section, Segmented, cx } from '../ui/kit';
import { FormSheet, type FieldSpec } from '../ui/forms';
import { AddButton, ListCard, Row } from './shared';
import { useToday } from './planning';

// ── Product inventory ───────────────────────────────────────
const CATEGORIES = ['Cleanser', 'Toner', 'Serum', 'Moisturiser', 'SPF', 'Exfoliant', 'Mask', 'Eye cream', 'Treatment', 'Oil', 'Lip', 'Body', 'Hair', 'Makeup', 'Other'];
const STOCK = [{ value: 'stocked', label: 'Stocked' }, { value: 'low', label: 'Running low' }, { value: 'empty', label: 'Empty' }];
const stockTone = (x?: Product['stock']) => (x === 'empty' ? 'bad' : x === 'low' ? 'warn' : 'good');
export const expiryOf = (p: Product) => [p.expiresOn, productExpiry(p)].filter(Boolean).sort()[0] as string | undefined;

function addToShopping(st: AppState, name: string) {
  let l = st.shopping[0]; if (!l) { l = { id: uid('sh'), name: 'Shopping', items: [] }; st.shopping.push(l); }
  if (!l.items.some((i) => !i.checked && i.name.toLowerCase() === name.toLowerCase())) l.items.push({ id: uid('it'), name, qty: 1, price: 0, checked: false, category: 'Beauty' });
}

export function ProductsTracker() {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<Product | null>(null);
  const [tab, setTab] = useState<'using' | 'finished'>('using');
  const list = s.products.filter((p) => !!p.finished === (tab === 'finished')).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  const save = (p: Product) => {
    const prev = s.products.find((x) => x.id === p.id);
    const next = { ...p };
    if (!prev && !next.startedOn) next.startedOn = next.openedOn ?? today;
    if (next.finished && !prev?.finished) next.stoppedOn = today;
    if (!next.finished) delete next.stoppedOn;
    act(A.upsert, 'products', next);
  };
  return (
    <div>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'using', label: 'In use' }, { value: 'finished', label: 'Stopped using' }]} />
      <div className="mt-3 space-y-2">
        {list.map((p) => {
          const exp = expiryOf(p);
          return (
            <Card key={p.id} onClick={() => setEdit(p)} className="!p-3">
              <div className="flex gap-3 items-center">
                {p.photoId ? <Photo id={p.photoId} className="h-14 w-14 rounded-2xl shrink-0" /> : <span className="h-14 w-14 rounded-2xl shrink-0 bg-surface2 grid place-items-center text-2xl" aria-hidden>🧴</span>}
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{p.name}</div>
                  <div className="text-xs text-muted truncate">{[p.brand, p.type].filter(Boolean).join(' · ')}</div>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {!p.finished && <Badge tone={stockTone(p.stock)}>{STOCK.find((x) => x.value === (p.stock ?? 'stocked'))!.label}</Badge>}
                    {exp && <Badge tone={exp < today ? 'bad' : exp <= addDays(today, 30) ? 'warn' : 'muted'}>{exp < today ? 'Expired' : `Use by ${fmtDate(exp)}`}</Badge>}
                  </div>
                </div>
                {!p.finished && (p.stock === 'low' || p.stock === 'empty') && (
                  <button type="button" aria-label={`Add ${p.name} to shopping list`} onClick={(e) => { e.stopPropagation(); act((st: AppState) => addToShopping(st, p.brand ? `${p.brand} ${p.name}` : p.name)); toast(`${p.name} is on your shopping list`, 'good'); }} className="h-10 w-10 grid place-items-center rounded-full border-2 border-line"><ShoppingCart size={16} /></button>
                )}
              </div>
            </Card>
          );
        })}
        {!list.length && <Empty icon="🧴" title={tab === 'using' ? 'No products yet' : 'Nothing stopped yet'} body={tab === 'using' ? 'Add what’s on your shelf; you can pick these when building routines.' : undefined} />}
      </div>
      <AddButton onClick={() => setEdit({ id: uid('pr'), name: '', type: 'Moisturiser', use: 'both', stock: 'stocked' })}>Add product</AddButton>
      {edit && <FormSheet title={edit.name || 'Product'} value={edit} fields={productFields} onClose={() => setEdit(null)} onSave={save}
        onDelete={s.products.some((p) => p.id === edit.id) ? () => { void deletePhoto(edit.photoId); act(A.remove, 'products', edit.id); } : undefined} />}
    </div>
  );
}
const productFields: FieldSpec<Product>[] = [
  { key: 'name', label: 'Product', type: 'text', required: true }, { key: 'brand', label: 'Brand', type: 'text' },
  { key: 'type', label: 'Category', type: 'chips', options: CATEGORIES.map((c) => ({ value: c, label: c })) },
  { key: 'photoId', label: 'Photo (optional)', type: 'photo' },
  { key: 'stock', label: 'How much is left', type: 'chips', options: STOCK },
  { key: 'use', label: 'Usually used', type: 'chips', options: [{ value: 'am', label: 'Morning' }, { value: 'pm', label: 'Evening' }, { value: 'both', label: 'Both' }, { value: 'none', label: 'Now and then' }] },
  { key: 'purchasedOn', label: 'Bought on', type: 'date' }, { key: 'openedOn', label: 'Opened on', type: 'date' },
  { key: 'expiresOn', label: 'Expiry date', type: 'date' },
  { key: 'paoMonths', label: 'Good for after opening', type: 'number', min: 1, max: 60, suffix: 'months', hint: 'The little open-jar symbol, e.g. 12M. We use whichever date comes first.' },
  { key: 'notes', label: 'Notes', type: 'textarea' }, { key: 'finished', label: 'Stopped using it', type: 'toggle', hint: 'Kept in your skin diary’s product history.' },
];

// ── Daily hygiene ───────────────────────────────────────────
const every = [0, 1, 2, 3, 4, 5, 6];
const PRESETS: { name: string; icon: string; time?: string; days?: number[] }[] = [
  { name: 'Brush teeth (morning)', icon: '🪥', time: '07:30' }, { name: 'Brush teeth (night)', icon: '🪥', time: '22:00' },
  { name: 'Floss', icon: '🦷', time: '22:05' }, { name: 'Shower', icon: '🚿' }, { name: 'Deodorant', icon: '🧼', time: '07:45' },
  { name: 'Moisturise', icon: '🧴', time: '22:10' }, { name: 'Wash hair', icon: '🫧', days: [0, 3] }, { name: 'Change pillowcase', icon: '🛏️', days: [0] },
];
const habitFields: FieldSpec<Habit>[] = [
  { key: 'name', label: 'Activity', type: 'text', required: true }, { key: 'icon', label: 'Icon', type: 'emoji' }, { key: 'color', label: 'Colour', type: 'color' },
  { key: 'schedule', label: 'How often', type: 'schedule', withEnd: true }, { key: 'alarm', label: 'Reminder', type: 'alarm' }, { key: 'archived', label: 'Paused', type: 'toggle' },
];

export function HygieneTracker() {
  const s = useApp(); const today = useToday(); const tf = s.settings.timeFormat;
  const [edit, setEdit] = useState<Habit | null>(null);
  const mine = s.habits.filter((h) => h.area === 'hygiene');
  const ids = new Set(mine.map((h) => h.id));
  const todays = agendaFor(s, today, today).filter((e) => e.src === 'habit' && ids.has(e.id));
  const add = (p: (typeof PRESETS)[number]) => {
    act(A.upsert, 'habits', { id: uid('hb'), name: p.name, icon: p.icon, color: '#6fb3c9', area: 'hygiene', schedule: { start: today, time: p.time, rec: { kind: 'weekly', days: p.days ?? every } } } satisfies Habit);
    toast(`Added ${p.name}`, 'good');
  };
  const missing = PRESETS.filter((p) => !mine.some((h) => h.name === p.name));
  return (
    <div>
      <Card>
        <h2 className="text-xl">Today</h2>
        {todays.length ? todays.map((e) => (
          <div key={e.key} className="flex items-center gap-3 py-1.5">
            <CheckCircle done={e.done} color="#6fb3c9" onClick={() => act(A.toggleKey, e.key, !e.done)} label={`${e.done ? 'Undo' : 'Done'}: ${e.title}`} />
            <span className="text-lg" aria-hidden>{e.icon}</span>
            <span className="flex-1">{e.title}</span>
            {e.time && <span className="text-xs text-muted">{fmtTime(e.time, tf)}</span>}
          </div>
        )) : <p className="text-sm text-muted mt-1">Nothing set for today. Add the basics below.</p>}
      </Card>
      {mine.length > 0 && (
        <Section title="Your hygiene list">
          <ListCard>{mine.map((h) => <Row key={h.id} onClick={() => setEdit(h)} leading={<span className="text-xl">{h.icon}</span>} title={<span className={cx(h.archived && 'text-muted line-through')}>{h.name}</span>} sub={`${describeRec(h.schedule.rec)}${h.schedule.time ? ` · ${fmtTime(h.schedule.time, tf)}` : ''}${h.alarm?.enabled ? ' · 🔔' : ''}`} />)}</ListCard>
        </Section>
      )}
      {missing.length > 0 && (
        <Section title="Quick add">
          <div className="flex flex-wrap gap-2">{missing.map((p) => <button key={p.name} type="button" onClick={() => add(p)} className="rounded-full border-2 border-line bg-surface px-3 min-h-10 text-sm font-semibold">{p.icon} {p.name}</button>)}</div>
        </Section>
      )}
      <AddButton onClick={() => setEdit({ id: uid('hb'), name: '', icon: '✨', color: '#6fb3c9', area: 'hygiene', schedule: { start: today, rec: { kind: 'weekly', days: every } } })}>Add your own</AddButton>
      <p className="text-xs text-muted mt-3 px-1">These also show under Habits, in your timeline and in check-ins. Tick them anywhere; it counts everywhere.</p>
      {edit && <FormSheet title={edit.name || 'Hygiene activity'} value={edit} fields={habitFields} onClose={() => setEdit(null)} onSave={(h) => act(A.upsert, 'habits', { ...h, area: 'hygiene' })} onDelete={s.habits.some((h) => h.id === edit.id) ? () => act(A.remove, 'habits', edit.id) : undefined} />}
    </div>
  );
}

// ── Skin diary ──────────────────────────────────────────────
const TAGS = ['Breakouts', 'Dryness', 'Irritation', 'Oiliness', 'Redness', 'Flaking', 'Calm', 'Glowing'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SkinDiaryTracker() {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<PhotoEntry | null>(null);
  const [view, setView] = useState<PhotoEntry | null>(null);
  const [picking, setPicking] = useState<string[] | null>(null);
  const [compare, setCompare] = useState<[PhotoEntry, PhotoEntry] | null>(null);
  const list = s.photos.filter((p) => p.kind === 'skin').sort((a, b) => b.date.localeCompare(a.date));
  const withPhotos = list.filter((p) => p.photoId);
  const reminder = s.habits.find((h) => h.area === 'skin' && !h.archived);
  const productHistory = useMemo(() => s.products.flatMap((p) => [
    ...(p.startedOn ?? p.openedOn ? [{ date: (p.startedOn ?? p.openedOn)!, text: `Started ${p.name}`, id: p.id + 's' }] : []),
    ...(p.stoppedOn ? [{ date: p.stoppedOn, text: `Stopped ${p.name}`, id: p.id + 'x' }] : []),
  ]).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20), [s.products]);

  const setReminder = (day: number) => {
    const h: Habit = reminder ? { ...reminder, schedule: { ...reminder.schedule, rec: { kind: 'weekly', days: [day] } } }
      : { id: uid('hb'), name: 'Skin progress photo', icon: '📸', color: '#d98aa6', area: 'skin', schedule: { start: today, time: '20:00', rec: { kind: 'weekly', days: [day] } }, alarm: { enabled: true, retryMin: 30 } as Habit['alarm'] };
    act(A.upsert, 'habits', h);
  };
  const save = (p: PhotoEntry) => {
    act(A.upsert, 'photos', p);
    // Adding today's photo ticks off this week's reminder, once, everywhere.
    if (reminder && p.photoId && p.date === today && occursOn(reminder.schedule, today) && !s.completions[`habit:${reminder.id}@${today}`]) act(A.toggleKey, `habit:${reminder.id}@${today}`, true);
  };
  const togglePick = (p: PhotoEntry) => setPicking((cur) => {
    const next = cur!.includes(p.id) ? cur!.filter((x) => x !== p.id) : [...cur!, p.id].slice(-2);
    if (next.length === 2) { const [a, b] = next.map((id) => withPhotos.find((x) => x.id === id)!).sort((x, y) => x.date.localeCompare(y.date)); setCompare([a, b]); return null; }
    return next;
  });

  return (
    <div>
      <Card>
        <div className="flex items-center gap-3">
          <Camera size={22} className="text-accent shrink-0" />
          <div className="flex-1 min-w-0"><div className="font-bold">Weekly photo reminder</div><div className="text-xs text-muted">{reminder ? `Every ${DOW[(reminder.schedule.rec as { days: number[] }).days?.[0] ?? 0]}${reminder.schedule.time ? ` at ${fmtTime(reminder.schedule.time, s.settings.timeFormat)}` : ''}. Same light, same angle.` : 'Off. Pick a day to turn it on.'}</div></div>
          {reminder && <button type="button" onClick={() => act(A.remove, 'habits', reminder.id)} className="text-xs font-bold text-muted underline">Turn off</button>}
        </div>
        <div className="flex gap-1 mt-2">{DOW.map((d, i) => <button key={d} type="button" aria-pressed={!!reminder && (reminder.schedule.rec as { days?: number[] }).days?.[0] === i} onClick={() => setReminder(i)} className={cx('flex-1 rounded-xl min-h-9 text-xs font-bold border-2', reminder && (reminder.schedule.rec as { days?: number[] }).days?.[0] === i ? 'bg-accent text-white border-accent' : 'border-line')}>{d}</button>)}</div>
      </Card>

      <div className="flex items-center justify-between mt-4 mb-2">
        <h2 className="text-xl">Diary</h2>
        {withPhotos.length >= 2 && (picking ? <Button size="sm" onClick={() => setPicking(null)}>Cancel</Button> : <Button size="sm" onClick={() => setPicking([])}><Columns2 size={14} /> Compare</Button>)}
      </div>
      {picking && <p className="text-sm text-accent font-bold mb-2">Pick two photos to see side by side ({picking.length}/2)</p>}
      {list.length ? (
        <div className="grid grid-cols-3 gap-2">
          {list.map((p) => (
            <button key={p.id} type="button" onClick={() => (picking ? p.photoId && togglePick(p) : setView(p))} aria-pressed={picking ? picking.includes(p.id) : undefined}
              className={cx('relative aspect-[3/4] rounded-2xl overflow-hidden border-2 text-left', picking?.includes(p.id) ? 'border-accent ring-4 ring-accent/30' : 'border-line', picking && !p.photoId && 'opacity-40')}>
              {p.photoId ? <Photo id={p.photoId} className="h-full w-full" alt="" /> : <span className="h-full w-full grid place-items-center bg-surface2 p-2 text-xs text-muted">{p.note || p.tags?.join(', ') || 'Note'}</span>}
              <span className="absolute bottom-0 inset-x-0 bg-black/50 text-white text-[11px] font-bold px-1.5 py-0.5">{fmtDate(p.date, { month: 'short', day: 'numeric' })}{p.tags?.length ? ` · ${p.tags.length} note${p.tags.length > 1 ? 's' : ''}` : ''}</span>
            </button>
          ))}
        </div>
      ) : <Empty icon="🪞" title="No entries yet" body="A photo, a note, or both." />}
      <AddButton onClick={() => setEdit({ id: uid('ph'), kind: 'skin', date: today, photoId: '', tags: [] })}>New diary entry</AddButton>

      <Section title="Product changes">
        {productHistory.length ? <ListCard>{productHistory.map((h) => <Row key={h.id} title={h.text} sub={relDay(h.date, today)} />)}</ListCard> : <p className="text-sm text-muted">Products you start or stop show here, so you can match changes to your skin.</p>}
      </Section>
      <p className="text-xs text-muted mt-3 px-1">🔒 Photos stay private on this device. When you sign in they go to your private storage, which only you can open.</p>

      {edit && <FormSheet title="Skin diary" value={edit} validate={(p) => (p.photoId || p.note?.trim() || p.tags?.length ? null : 'Add a photo, a note or a tag.')} fields={[
        { key: 'photoId', label: 'Photo (optional)', type: 'photo' }, { key: 'date', label: 'Date', type: 'date' },
        { key: 'tags', label: 'How’s your skin?', type: 'custom', render: (d, set) => <div className="flex flex-wrap gap-1.5">{TAGS.map((t) => { const on = d.tags?.includes(t); return <button key={t} type="button" aria-pressed={on} onClick={() => set({ tags: on ? d.tags!.filter((x) => x !== t) : [...(d.tags ?? []), t] })} className={cx('rounded-full px-3 min-h-9 text-sm font-semibold border-2', on ? 'bg-accent text-white border-accent' : 'border-line bg-surface')}>{t}</button>; })}</div> },
        { key: 'note', label: 'Notes', type: 'textarea', placeholder: 'Anything new: products, stress, sleep, weather…' },
      ]} onClose={() => setEdit(null)} onSave={save} onDelete={s.photos.some((p) => p.id === edit.id) ? () => { if (edit.photoId) void deletePhoto(edit.photoId); act(A.remove, 'photos', edit.id); } : undefined} />}

      {view && (
        <div className="fixed inset-0 z-[70] bg-black/85 flex flex-col p-4 safe-top safe-bottom" role="dialog" aria-label="Diary entry">
          <div className="flex justify-between text-white"><span className="font-bold">{fmtDate(view.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span><button onClick={() => setView(null)} aria-label="Close"><X /></button></div>
          {view.photoId ? <Photo id={view.photoId} className="flex-1 min-h-0 w-full object-contain my-3 rounded-2xl" /> : <div className="flex-1" />}
          {!!view.tags?.length && <div className="flex flex-wrap gap-1.5 justify-center">{view.tags.map((t) => <span key={t} className="rounded-full bg-white/15 text-white text-xs font-bold px-2.5 py-1">{t}</span>)}</div>}
          {view.note && <p className="text-white text-center mt-2 whitespace-pre-wrap">{view.note}</p>}
          <Button className="mt-3" onClick={() => { setEdit(view); setView(null); }}>Edit</Button>
        </div>
      )}
      {compare && (
        <div className="fixed inset-0 z-[70] bg-black/90 flex flex-col p-3 safe-top safe-bottom" role="dialog" aria-label="Compare photos">
          <div className="flex justify-between text-white mb-2"><span className="font-bold">Side by side</span><button onClick={() => setCompare(null)} aria-label="Close"><X /></button></div>
          <div className="flex-1 min-h-0 grid grid-cols-2 gap-2">
            {compare.map((p) => (
              <div key={p.id} className="flex flex-col min-h-0">
                <Photo id={p.photoId} className="flex-1 min-h-0 w-full object-contain rounded-xl" />
                <p className="text-white text-center text-sm font-bold mt-1">{fmtDate(p.date, { month: 'short', day: 'numeric', year: 'numeric' })}</p>
                {!!p.tags?.length && <p className="text-white/80 text-center text-xs">{p.tags.join(', ')}</p>}
              </div>
            ))}
          </div>
          <p className="text-white/80 text-center text-sm mt-2">{Math.round((new Date(compare[1].date).getTime() - new Date(compare[0].date).getTime()) / 86400000)} days apart</p>
        </div>
      )}
    </div>
  );
}
