// The wardrobe → a walk-in closet. Inventory, adding clothes (manual,
// garment photo, on-body photo), the photographic paper-doll dressing room,
// saved outfits, OOTD history, laundry and storage spots. Everything works
// offline on this device; nothing is sent to any AI service.
import { useMemo, useState } from 'react';
import { ArrowDownUp, Camera, CheckSquare, ChevronLeft, ChevronRight, Heart, ImagePlus, Lock, LockOpen, Move, Search, Shirt, Shuffle, Sparkles, Trash2, Unlock, User, X } from 'lucide-react';
import type { AppState, ClosetSlot, ClothingItem, Laundry, Outfit, Placement, StorageSpot } from '../../core/types';
import { act, getState, toast, useApp } from '../../store/store';
import * as A from '../../core/actions';
import { CATEGORIES, COLORS, placementFor, LAUNDRY, LAYER, SLOTS, available, catOf, itemName, logWorn, outfitItems, slotOf } from '../../core/closet';
import { savePhotoData, deletePhoto, usePhoto, loadPhoto } from '../../services/photos';
import { uid } from '../../core/ids';
import { fmtDate } from '../../core/time';
import { Badge, Button, Card, Empty, Section, Segmented, Sheet, askConfirm, cx } from '../../ui/kit';
import { FormSheet, type FieldSpec } from '../../ui/forms';
import { AddButton, ListCard, Row } from '../shared';
import { useToday } from '../planning';
import { Silhouette } from './Silhouette';
import { ImageEditor } from './ImageEditor';
import { CameraCapture, BODY_OUTLINE } from './Camera';
import { PhotoDiary } from '../mirror';

const go = (tracker: string, param?: string) => act(A.go, { view: 'tracker', cat: 'wardrobe', tracker, param });
const blank = (p: Partial<ClothingItem> = {}): ClothingItem => ({ id: uid('cl'), createdAt: Date.now(), category: 'tops', sub: 'T-shirt', color: COLORS[0].hex, colorName: COLORS[0].name, laundry: 'clean', wears: 0, ...p });

/** Shows the best picture we have: garment photo, else on-body photo, else a silhouette. */
export function ItemThumb({ item, className }: { item: ClothingItem; className?: string }) {
  const src = usePhoto(item.garmentPhoto ?? item.bodyPhoto);
  return src ? <img src={src} alt="" className={cx('object-contain', className)} /> : <Silhouette item={item} className={className} />;
}

// ── Inventory ───────────────────────────────────────────────
export function ClosetTracker() {
  const s = useApp();
  const [q, setQ] = useState(''); const [cat, setCat] = useState('all'); const [sort, setSort] = useState<'new' | 'worn' | 'least' | 'name'>('new');
  const [fav, setFav] = useState(false); const [spot, setSpot] = useState('all');
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [edit, setEdit] = useState<ClothingItem | null>(null);
  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = s.closet.filter((i) => (cat === 'all' || i.category === cat) && (!fav || i.fav) && (spot === 'all' || i.locationId === spot)
      && (!t || [itemName(i), i.brand, i.colorName, i.sub, ...(i.tags ?? [])].some((x) => x?.toLowerCase().includes(t))));
    l = [...l].sort((a, b) => sort === 'name' ? itemName(a).localeCompare(itemName(b)) : sort === 'worn' ? b.wears - a.wears : sort === 'least' ? a.wears - b.wears || (a.lastWorn ?? '').localeCompare(b.lastWorn ?? '') : b.createdAt - a.createdAt);
    return l;
  }, [s.closet, q, cat, fav, sort, spot]);
  const bulk = (fn: (st: AppState, i: ClothingItem) => void) => { act((st: AppState) => { for (const i of st.closet) if (sel?.has(i.id)) fn(st, i); }); toast(`Updated ${sel?.size} item${sel?.size === 1 ? '' : 's'}`, 'good'); setSel(null); };
  return (
    <div>
      <div className="flex gap-2">
        <label className="flex-1 flex items-center gap-2 rounded-2xl border-2 border-line bg-surface px-3"><Search size={16} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search colour, brand, tag…" aria-label="Search clothes" className="!border-0 !bg-transparent flex-1 min-h-11 !p-0" /></label>
        <Button aria-pressed={fav} onClick={() => setFav(!fav)} aria-label="Favourites only"><Heart size={16} className={fav ? 'fill-current' : ''} /></Button>
        <Button aria-pressed={!!sel} onClick={() => setSel(sel ? null : new Set())} aria-label="Select several"><CheckSquare size={16} /></Button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mt-2 pb-1">
        {[{ id: 'all', label: 'All' }, ...CATEGORIES].map((c) => <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)} className={cx('shrink-0 rounded-full border-2 px-3 min-h-9 text-sm font-semibold', cat === c.id ? 'border-accent bg-accent/15' : 'border-line')}>{c.label}</button>)}
      </div>
      <div className="flex gap-2 mt-1 items-center text-sm">
        <ArrowDownUp size={14} className="text-muted" />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort" className="!min-h-9 !py-0 flex-1"><option value="new">Newest</option><option value="worn">Most worn</option><option value="least">Least worn</option><option value="name">A–Z</option></select>
        {s.closetSpots.length > 0 && <select value={spot} onChange={(e) => setSpot(e.target.value)} aria-label="Storage spot" className="!min-h-9 !py-0 flex-1"><option value="all">Anywhere</option>{s.closetSpots.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      </div>
      {sel && (
        <Card className="mt-2 !p-2.5">
          <div className="text-xs font-bold text-muted mb-1.5">{sel.size} selected · <button className="underline" onClick={() => setSel(new Set(items.map((i) => i.id)))}>select all shown</button></div>
          <div className="flex flex-wrap gap-1.5">
            {LAUNDRY.map((l) => <Button key={l.value} size="sm" disabled={!sel.size} onClick={() => bulk((_, i) => { i.laundry = l.value; })}>{l.label}</Button>)}
            {s.closetSpots.length > 0 && <select aria-label="Move to" disabled={!sel.size} className="!min-h-9 !py-0" value="" onChange={(e) => e.target.value && bulk((_, i) => { i.locationId = e.target.value === 'none' ? undefined : e.target.value; })}><option value="">Move to…</option>{s.closetSpots.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="none">No spot</option></select>}
            <Button size="sm" variant="danger" disabled={!sel.size} onClick={() => askConfirm(`Delete ${sel.size} item${sel.size === 1 ? '' : 's'}?`, () => bulk((st, i) => { st.closet = st.closet.filter((x) => x.id !== i.id); }))}><Trash2 size={14} /></Button>
          </div>
        </Card>
      )}
      <div className="grid grid-cols-3 gap-2 mt-3">
        {items.map((i) => {
          const picked = sel?.has(i.id);
          return (
            <button key={i.id} type="button" aria-pressed={sel ? picked : undefined} onClick={() => sel ? setSel(new Set(picked ? [...sel].filter((x) => x !== i.id) : [...sel, i.id])) : setEdit(i)}
              className={cx('rounded-2xl border-2 bg-surface p-1.5 text-left', picked ? 'border-accent ring-2 ring-accent/40' : 'border-line')}>
              <div className="relative aspect-square rounded-xl bg-surface2 grid place-items-center overflow-hidden">
                <ItemThumb item={i} className="h-[86%] w-[86%]" />
                {i.fav && <Heart size={13} className="absolute top-1 right-1 fill-current text-accent" />}
                <span className="absolute bottom-1 left-1 h-2.5 w-2.5 rounded-full" style={{ background: LAUNDRY.find((l) => l.value === i.laundry)!.color }} title={i.laundry} />
              </div>
              <div className="text-xs font-bold truncate mt-1">{itemName(i)}</div>
              <div className="text-[10px] text-muted">{i.wears ? `worn ${i.wears}×` : 'not worn yet'}</div>
            </button>
          );
        })}
      </div>
      {!s.closet.length && <Empty icon="👗" title="Your closet is empty" body="Add pieces with or without photos. A colour and a type is enough." />}
      <AddButton onClick={() => go('closetadd')}>Add clothing</AddButton>
      {edit && <ItemEditor item={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

const itemFields = (spots: StorageSpot[]): FieldSpec<ClothingItem>[] => [
  { key: 'name', label: 'Name (optional)', type: 'text', placeholder: 'Leave blank for “black crop top”' },
  { key: 'category', label: 'Category', type: 'chips', options: CATEGORIES.map((c) => ({ value: c.id, label: c.label })) },
  { key: 'sub', label: 'Type', type: 'custom', render: (d, set) => <div className="flex flex-wrap gap-1.5">{catOf(d.category).subs.map((x) => <button key={x} type="button" aria-pressed={d.sub === x} onClick={() => set({ sub: x })} className={cx('rounded-full border-2 px-3 min-h-9 text-sm font-semibold', d.sub === x ? 'border-accent bg-accent/15' : 'border-line')}>{x}</button>)}</div> },
  { key: 'color', label: 'Colour', type: 'custom', render: (d, set) => <ColorPick value={d.color} onChange={(hex, name) => set({ color: hex, colorName: name })} /> },
  { key: 'brand', label: 'Brand', type: 'text' }, { key: 'size', label: 'Size', type: 'text' },
  { key: 'seasons', label: 'Season', type: 'custom', render: (d, set) => <div className="flex gap-1.5">{(['spring', 'summer', 'autumn', 'winter'] as const).map((x) => { const on = d.seasons?.includes(x); return <button key={x} type="button" aria-pressed={on} onClick={() => set({ seasons: on ? d.seasons!.filter((y) => y !== x) : [...(d.seasons ?? []), x] })} className={cx('rounded-full border-2 px-3 min-h-9 text-sm font-semibold capitalize', on ? 'border-accent bg-accent/15' : 'border-line')}>{x}</button>; })}</div> },
  { key: 'price', label: 'Price paid (optional)', type: 'money' },
  ...(spots.length ? [{ key: 'locationId', label: 'Kept in', type: 'select', options: [{ value: '', label: 'Not set' }, ...spots.map((x) => ({ value: x.id, label: x.name }))] } as FieldSpec<ClothingItem>] : []),
  { key: 'laundry', label: 'Laundry', type: 'chips', options: LAUNDRY.map((l) => ({ value: l.value, label: l.label })) },
  { key: 'tags', label: 'Tags', type: 'custom', render: (d, set) => <input value={(d.tags ?? []).join(', ')} onChange={(e) => set({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="work, going out, comfy" /> },
  { key: 'fav', label: 'Favourite', type: 'toggle' },
];

function ColorPick({ value, onChange }: { value: string; onChange: (hex: string, name?: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 items-center">
      {COLORS.map((c) => <button key={c.hex} type="button" aria-label={c.name} aria-pressed={value === c.hex} onClick={() => onChange(c.hex, c.name)} className={cx('h-9 w-9 rounded-full border-2', value === c.hex ? 'border-accent ring-2 ring-accent/50' : 'border-line')} style={{ background: c.hex }} />)}
      <label className="h-9 w-9 rounded-full border-2 border-dashed border-line grid place-items-center text-xs cursor-pointer" aria-label="Custom colour">+<input type="color" value={value} onChange={(e) => onChange(e.target.value, undefined)} className="sr-only" /></label>
    </div>
  );
}

/** Edit an item, and add or replace its photos without making a duplicate. */
function ItemEditor({ item, onClose }: { item: ClothingItem; onClose: () => void }) {
  const s = useApp();
  const exists = s.closet.some((i) => i.id === item.id);
  const [photoFlow, setPhotoFlow] = useState<'garment' | 'body' | null>(null);
  const cur = s.closet.find((i) => i.id === item.id) ?? item;
  return (
    <>
      <FormSheet title={exists ? itemName(cur) : 'New piece'} value={cur} fields={[
        { key: 'garmentPhoto', label: 'Photos', type: 'custom', render: () => <PhotoSlots item={cur} onGarment={() => setPhotoFlow('garment')} onBody={() => setPhotoFlow('body')} /> },
        ...itemFields(s.closetSpots),
      ]} onClose={onClose}
        onSave={(i) => act(A.upsert, 'closet', { ...i, wears: i.wears ?? 0 })}
        onDelete={exists ? () => askConfirm(`Delete ${itemName(cur)}?`, () => { void deletePhoto(cur.garmentPhoto); void deletePhoto(cur.bodyPhoto); act(A.remove, 'closet', cur.id); onClose(); }) : undefined} />
      {photoFlow && <PhotoFlow item={cur} kind={photoFlow} onDone={() => setPhotoFlow(null)} />}
    </>
  );
}

function PhotoSlots({ item, onGarment, onBody }: { item: ClothingItem; onGarment: () => void; onBody: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={onGarment} className="rounded-2xl border-2 border-dashed border-line p-2 text-center">
        <div className="aspect-square rounded-xl bg-surface2 grid place-items-center overflow-hidden mb-1">{item.garmentPhoto ? <PhotoImg id={item.garmentPhoto} /> : <Silhouette item={item} className="h-3/4 w-3/4 opacity-80" />}</div>
        <span className="text-xs font-bold">{item.garmentPhoto ? 'Replace garment photo' : 'Garment photo'}</span>
      </button>
      <button type="button" onClick={onBody} className="rounded-2xl border-2 border-dashed border-line p-2 text-center">
        <div className="aspect-square rounded-xl bg-surface2 grid place-items-center overflow-hidden mb-1">{item.bodyPhoto ? <PhotoImg id={item.bodyPhoto} /> : <User size={34} className="text-muted" />}</div>
        <span className="text-xs font-bold">{item.bodyPhoto ? 'Replace on-body photo' : 'On-body photo'}</span>
      </button>
    </div>
  );
}
const PhotoImg = ({ id }: { id: string }) => { const src = usePhoto(id); return src ? <img src={src} alt="" className="h-full w-full object-contain" /> : null; };

/** Camera/upload → editor → saved onto the same item (old photo replaced, no duplicate). */
function PhotoFlow({ item, kind, onDone }: { item: ClothingItem; kind: 'garment' | 'body'; onDone: () => void }) {
  const s = useApp();
  const base = usePhoto(s.closetBase?.photoId);
  const [raw, setRaw] = useState<string | null>(null);
  const [cam, setCam] = useState(true);
  const slot = slotOf(item);
  const band = { head: [0, 84], top: [14, 50], outer: [12, 40], full: [14, 10], bottom: [44, 10], shoes: [86, 0], accessory: [20, 20] }[slot];
  const save = async (png: string, crop: { t: number; b: number; l: number; r: number }) => {
    const id = await savePhotoData(png);
    const old = kind === 'garment' ? item.garmentPhoto : item.bodyPhoto;
    const placement: Placement | undefined = kind === 'body' ? { x: (crop.l + (100 - crop.r)) / 200, y: (crop.t + (100 - crop.b)) / 200, w: (100 - crop.l - crop.r) / 100 } : undefined;
    const isNew = !getState().closet.some((x) => x.id === item.id);
    const guess = isNew ? await colourOf(png) : null;
    act((st: AppState) => { const i = st.closet.find((x) => x.id === item.id); const target = i ?? item;
      if (guess) { target.color = guess.hex; target.colorName = guess.name; }
      if (kind === 'garment') target.garmentPhoto = id; else { target.bodyPhoto = id; target.placement = placement; }
      if (!i) st.closet.push({ ...target }); });
    if (old) void deletePhoto(old);
    toast(kind === 'garment' ? 'Garment photo saved' : 'On-body photo saved and lined up with your base photo', 'good');
    onDone();
  };
  if (cam && !raw) return <CameraCapture title={kind === 'garment' ? 'Photograph the garment' : `Wearing your ${itemName(item)}`} ghost={kind === 'body' ? base ?? undefined : undefined} onClose={onDone} onPhoto={(d) => { setRaw(d); setCam(false); }} />;
  if (!raw) return null;
  return <ImageEditor src={raw} title={kind === 'garment' ? 'Clean up the garment' : 'Crop to the garment'} onCancel={onDone} onSave={(png, crop) => void save(png, crop)}
    initialCrop={kind === 'body' ? { t: band[0], b: band[1], l: 0, r: 0 } : undefined} />;
}

/** Nearest named colour to the garment's average colour (ignores transparent and near-white/edge pixels). */
async function colourOf(png: string) {
  const img = await new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = png; });
  const c = document.createElement('canvas'); const k = 64 / Math.max(img.width, img.height); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data;
  let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
  if (!n) return null; r /= n; gg /= n; b /= n;
  let best = COLORS[0], bd = Infinity; for (const col of COLORS) { const v = parseInt(col.hex.slice(1), 16); const dd = (((v >> 16) & 255) - r) ** 2 + (((v >> 8) & 255) - gg) ** 2 + ((v & 255) - b) ** 2; if (dd < bd) { bd = dd; best = col; } }
  return best;
}

// ── Add clothing ────────────────────────────────────────────
export function ClosetAddTracker() {
  const s = useApp();
  const [quick, setQuick] = useState<ClothingItem>(blank());
  const [edit, setEdit] = useState<ClothingItem | null>(null);
  const [flow, setFlow] = useState<{ item: ClothingItem; kind: 'garment' | 'body' } | null>(null);
  const added = s.closet.slice(-6).reverse();
  return (
    <div>
      <h2 className="text-2xl">Three ways in</h2>
      <div className="grid gap-2 mt-2">
        <MethodCard icon={<Shirt />} title="Just describe it" body="Pick a type and colour. You get a matching silhouette; add photos later." onClick={() => setEdit(blank())} />
        <MethodCard icon={<Camera />} title="Photo of the garment" body="Lay it flat or hang it against a plain wall. The background can be removed on your phone." onClick={() => setFlow({ item: blank(), kind: 'garment' })} />
        <MethodCard icon={<User />} title="Photo of you wearing it" body={s.closetBase ? 'Line up with your base photo, then crop to the piece.' : 'Set up your base photo in the dressing room first for the best fit.'} onClick={() => setFlow({ item: blank(), kind: 'body' })} />
      </div>
      <Section title="Quick add (bulk)">
        <Card>
          <p className="text-sm text-muted mb-2">Tap through your drawers fast: choose, add, repeat. Details can wait.</p>
          <div className="flex flex-wrap gap-1.5">{CATEGORIES.map((c) => <button key={c.id} type="button" aria-pressed={quick.category === c.id} onClick={() => setQuick({ ...quick, category: c.id, sub: c.subs[0] })} className={cx('rounded-full border-2 px-3 min-h-9 text-sm font-semibold', quick.category === c.id ? 'border-accent bg-accent/15' : 'border-line')}>{c.label}</button>)}</div>
          <div className="flex flex-wrap gap-1.5 mt-2">{catOf(quick.category).subs.map((x) => <button key={x} type="button" aria-pressed={quick.sub === x} onClick={() => setQuick({ ...quick, sub: x })} className={cx('rounded-full border-2 px-3 min-h-9 text-sm', quick.sub === x ? 'border-accent bg-accent/15 font-bold' : 'border-line')}>{x}</button>)}</div>
          <div className="mt-2"><ColorPick value={quick.color} onChange={(hex, name) => setQuick({ ...quick, color: hex, colorName: name })} /></div>
          <div className="flex items-center gap-3 mt-3">
            <Silhouette item={quick} className="h-14 w-14" />
            <span className="flex-1 font-bold">{itemName(quick)}</span>
            <Button variant="primary" onClick={() => { act(A.upsert, 'closet', { ...quick, id: uid('cl'), createdAt: Date.now() }); toast(`Added ${itemName(quick)}`, 'good'); }}>Add</Button>
          </div>
        </Card>
      </Section>
      {added.length > 0 && <Section title="Just added"><div className="grid grid-cols-6 gap-1.5">{added.map((i) => <button key={i.id} onClick={() => setEdit(i)} className="aspect-square rounded-xl bg-surface2 grid place-items-center" aria-label={`Edit ${itemName(i)}`}><ItemThumb item={i} className="h-4/5 w-4/5" /></button>)}</div></Section>}
      {edit && <ItemEditor item={edit} onClose={() => setEdit(null)} />}
      {flow && <PhotoFlow item={flow.item} kind={flow.kind} onDone={() => { const made = getState().closet.find((i) => i.id === flow.item.id); setFlow(null); if (made) setEdit(made); }} />}
    </div>
  );
}
function MethodCard({ icon, title, body, onClick }: { icon: React.ReactNode; title: string; body: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex gap-3 items-start text-left rounded-2xl border-2 border-line bg-surface p-3"><span className="h-11 w-11 shrink-0 rounded-2xl bg-accent/15 text-accent grid place-items-center">{icon}</span><span><span className="font-bold block">{title}</span><span className="text-sm text-muted">{body}</span></span></button>;
}

// ── Dressing room (the paper doll) ──────────────────────────
type Pick = Partial<Record<ClosetSlot, string | null>>;

export function Doll({ picks, adjust, onMove, className }: { picks: ClothingItem[]; adjust?: string | null; onMove?: (id: string, p: Placement) => void; className?: string }) {
  const s = useApp();
  const base = usePhoto(s.closetBase?.photoId);
  const [ratio, setRatio] = useState(0.5);
  const ordered = [...picks].sort((a, b) => LAYER[slotOf(a)] - LAYER[slotOf(b)]);
  const drag = (i: ClothingItem) => (e: React.PointerEvent) => {
    if (adjust !== i.id || !onMove) return;
    const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const { aspect: _a, ...p0 } = placementFor(i); const sx = e.clientX, sy = e.clientY;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const mv = (ev: PointerEvent) => onMove(i.id, { ...p0, x: p0.x + (ev.clientX - sx) / box.width, y: p0.y + (ev.clientY - sy) / box.height });
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  return (
    <div className={cx('relative mx-auto', className)} style={{ aspectRatio: String(ratio) }}>
      {base ? <img src={base} alt="Your base photo" className="absolute inset-0 h-full w-full object-contain" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
        : <svg viewBox="0 0 100 200" className="absolute inset-0 h-full w-full" aria-hidden><path d={BODY_OUTLINE} fill="rgb(var(--surface-2))" stroke="rgb(var(--line))" strokeWidth="1" /></svg>}
      {ordered.map((i) => {
        const p = placementFor(i);
        return (
          <div key={i.id} onPointerDown={drag(i)} className={cx('absolute -translate-x-1/2 -translate-y-1/2', adjust === i.id ? 'outline outline-2 outline-dashed outline-accent cursor-move touch-none' : 'pointer-events-none')}
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%` }}>
            <DollPiece item={i} aspect={p.aspect} />
          </div>
        );
      })}
    </div>
  );
}
/** Priority: on-body photo → garment photo → silhouette. */
function DollPiece({ item, aspect }: { item: ClothingItem; aspect: number }) {
  const body = usePhoto(item.bodyPhoto); const garment = usePhoto(item.garmentPhoto);
  const src = body ?? garment;
  return src ? <img src={src} alt="" className="w-full h-auto select-none" draggable={false} /> : <Silhouette item={item} stretch className="w-full h-auto" style={{ aspectRatio: String(aspect) }} />;
}

export function DressingRoomTracker({ param }: { param?: string }) {
  const s = useApp(); const today = useToday();
  const editing = param ? s.outfits.find((o) => o.id === param) : undefined;
  const [picks, setPicks] = useState<Pick>(() => ({ ...(editing?.items ?? {}) }));
  const [locked, setLocked] = useState<Set<ClosetSlot>>(new Set());
  const [hidden, setHidden] = useState<Set<ClosetSlot>>(new Set(['head', 'accessory']));
  const [cleanOnly, setCleanOnly] = useState(true); const [favOnly, setFavOnly] = useState(false);
  const [adjust, setAdjust] = useState<string | null>(null);
  const [saveSheet, setSaveSheet] = useState<Outfit | null>(null);
  const [baseFlow, setBaseFlow] = useState<'cam' | string | null>(null);
  const pool = (slot: ClosetSlot) => s.closet.filter((i) => slotOf(i) === slot && (!cleanOnly || available(i)) && (!favOnly || i.fav));
  const chosen = Object.values(picks).filter(Boolean).map((id) => s.closet.find((i) => i.id === id)).filter((x): x is ClothingItem => !!x);
  const choose = (slot: ClosetSlot, id: string | null) => setPicks((p) => {
    const n = { ...p, [slot]: id };
    if (id && slot === 'full') { n.top = null; n.bottom = null; }        // a dress replaces top + bottom
    if (id && (slot === 'top' || slot === 'bottom')) n.full = null;
    return n;
  });
  const shuffle = () => setPicks((p) => { const n = { ...p }; for (const { slot } of SLOTS) { if (locked.has(slot) || hidden.has(slot)) continue; const l = pool(slot); n[slot] = l.length ? l[Math.floor(Math.random() * l.length)].id : null; }
    if (n.full && Math.random() < 0.6) n.full = null; if (n.full) { n.top = null; n.bottom = null; } return n; });
  const move = (id: string, pl: Placement) => act((st: AppState) => { const i = st.closet.find((x) => x.id === id); if (i) i.placement = pl; });
  const adjItem = adjust ? s.closet.find((i) => i.id === adjust) : undefined;

  if (!s.closetBase && baseFlow === null) return <BaseSetup onStart={() => setBaseFlow('cam')} />;
  if (baseFlow === 'cam') return <CameraCapture title="Your base photo" onClose={() => setBaseFlow(null)} onPhoto={(d) => setBaseFlow(d)} />;
  if (baseFlow) return <ImageEditor src={baseFlow} title="Tidy your base photo" onCancel={() => setBaseFlow(null)} onSave={async (png) => { const id = await savePhotoData(png); const old = getState().closetBase?.photoId; act((st: AppState) => { st.closetBase = { photoId: id, takenAt: Date.now() }; }); if (old) void deletePhoto(old); setBaseFlow(null); toast('Base photo saved. Only you can see it.', 'good'); }} />;

  return (
    <div>
      <div className="flex gap-1.5 flex-wrap items-center">
        <Button size="sm" aria-pressed={cleanOnly} onClick={() => setCleanOnly(!cleanOnly)}>{cleanOnly ? 'Clean only' : 'Incl. laundry'}</Button>
        <Button size="sm" aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}><Heart size={14} /> Favs</Button>
        <Button size="sm" onClick={shuffle}><Shuffle size={14} /> Shuffle</Button>
        <Button size="sm" onClick={() => setBaseFlow('cam')}><Camera size={14} /> Base photo</Button>
      </div>
      <div className="mt-3 rounded-3xl bg-surface2/60 p-2">
        <Doll picks={chosen} adjust={adjust} onMove={move} className="h-[46vh] max-h-[520px]" />
      </div>
      {adjItem && (
        <Card className="mt-2 !p-2.5">
          <div className="flex items-center gap-2 text-sm"><Move size={15} /><b className="flex-1 truncate">Drag {itemName(adjItem)} into place</b><Button size="sm" onClick={() => setAdjust(null)}>Done</Button></div>
          <label className="flex items-center gap-2 text-xs font-bold text-muted mt-2"><span>Size</span><input type="range" min={0.08} max={1.2} step={0.01} value={placementFor(adjItem).w} onChange={(e) => { const { aspect: _a, ...p } = placementFor(adjItem); move(adjItem.id, { ...p, w: Number(e.target.value) }); }} className="flex-1" aria-label="Size" /></label>
          <button className="text-xs underline text-muted mt-1" onClick={() => act((st: AppState) => { const i = st.closet.find((x) => x.id === adjItem.id); if (i) delete i.placement; })}>Reset position</button>
        </Card>
      )}
      <div className="mt-3 space-y-2">
        {SLOTS.map(({ slot, label }) => hidden.has(slot) ? null : (
          <CarouselRow key={slot} label={label} items={pool(slot)} value={picks[slot] ?? null} locked={locked.has(slot)}
            onPick={(id) => choose(slot, id)} onLock={() => setLocked((l) => { const n = new Set(l); if (n.has(slot)) n.delete(slot); else n.add(slot); return n; })}
            onHide={() => setHidden((h) => new Set([...h, slot]))} onAdjust={(id) => setAdjust(adjust === id ? null : id)} />
        ))}
      </div>
      {hidden.size > 0 && <div className="mt-2 flex flex-wrap gap-1.5 text-xs">{[...hidden].map((slot) => <button key={slot} className="rounded-full border-2 border-dashed border-line px-2.5 min-h-8 font-bold" onClick={() => setHidden((h) => { const n = new Set(h); n.delete(slot); return n; })}>+ {SLOTS.find((x) => x.slot === slot)!.label}</button>)}</div>}
      <div className="grid grid-cols-2 gap-2 mt-4">
        <Button variant="primary" disabled={!chosen.length} onClick={() => setSaveSheet(editing ? { ...editing, items: clean(picks) } : { id: uid('of'), name: '', items: clean(picks), createdAt: Date.now() })}>{editing ? 'Save changes' : 'Save outfit'}</Button>
        <Button disabled={!chosen.length} onClick={() => { act((st: AppState) => logWorn(st, today, chosen.map((i) => i.id), { outfitId: editing?.id })); toast('Logged as today’s outfit. Wear counts updated.', 'good'); }}>Wear it today</Button>
      </div>
      <p className="text-[11px] text-muted mt-2">Saving or trying things on never changes wear counts. Only “Wear it today” does.</p>
      {saveSheet && <FormSheet title={editing ? 'Edit outfit' : 'Save outfit'} value={saveSheet} onClose={() => setSaveSheet(null)} validate={(o) => (o.name.trim() ? null : 'Give it a name.')}
        fields={[{ key: 'name', label: 'Name', type: 'text', required: true, placeholder: 'Monday office, date night…' }, { key: 'tags', label: 'Tags', type: 'custom', render: (d, set) => <input value={(d.tags ?? []).join(', ')} onChange={(e) => set({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="work, weekend" /> }, { key: 'scheduled', label: 'Plan it for a day (optional)', type: 'date' }, { key: 'fav', label: 'Favourite', type: 'toggle' }]}
        onSave={(o) => { act(A.upsert, 'outfits', o); toast(o.scheduled ? `Saved for ${fmtDate(o.scheduled)}` : 'Outfit saved', 'good'); }} />}
    </div>
  );
}
const clean = (p: Pick) => Object.fromEntries(Object.entries(p).filter(([, v]) => !!v)) as Outfit['items'];

function CarouselRow({ label, items, value, locked, onPick, onLock, onHide, onAdjust }: { label: string; items: ClothingItem[]; value: string | null; locked: boolean; onPick: (id: string | null) => void; onLock: () => void; onHide: () => void; onAdjust: (id: string) => void }) {
  const idx = value ? items.findIndex((i) => i.id === value) : -1;
  const step = (d: number) => { if (locked || !items.length) return; const n = idx + d; onPick(n < 0 ? (n === -1 ? null : items[items.length - 1].id) : n >= items.length ? null : items[n].id); };
  return (
    <div className={cx('rounded-2xl border-2 bg-surface p-2', locked ? 'border-accent/60' : 'border-line')}>
      <div className="flex items-center gap-1 text-xs font-bold text-muted mb-1">
        <span className="flex-1 uppercase tracking-wider">{label}{locked ? ' · locked' : ''}</span>
        {value && <button onClick={() => onAdjust(value)} aria-label={`Adjust ${label} position`} className="h-8 w-8 grid place-items-center"><Move size={14} /></button>}
        <button onClick={onLock} aria-label={locked ? `Unlock ${label}` : `Lock ${label}`} aria-pressed={locked} className="h-8 w-8 grid place-items-center">{locked ? <Lock size={14} /> : <LockOpen size={14} />}</button>
        <button onClick={onHide} aria-label={`Hide ${label}`} className="h-8 w-8 grid place-items-center"><X size={14} /></button>
      </div>
      <div className="flex items-center gap-1">
        <button onClick={() => step(-1)} disabled={locked} aria-label={`Previous ${label}`} className="h-12 w-8 grid place-items-center disabled:opacity-30"><ChevronLeft size={18} /></button>
        <div className="flex-1 flex gap-1.5 overflow-x-auto no-scrollbar snap-x snap-mandatory">
          <button type="button" disabled={locked} aria-pressed={!value} onClick={() => onPick(null)} className={cx('snap-center shrink-0 h-14 w-14 rounded-xl border-2 text-[10px] font-bold text-muted', !value ? 'border-accent' : 'border-line')}>None</button>
          {items.map((i) => (
            <button key={i.id} type="button" disabled={locked && i.id !== value} aria-pressed={i.id === value} aria-label={itemName(i)} onClick={() => onPick(i.id)}
              className={cx('snap-center shrink-0 h-14 w-14 rounded-xl border-2 bg-surface2 grid place-items-center relative', i.id === value ? 'border-accent ring-2 ring-accent/40' : 'border-line', !available(i) && 'opacity-50')}>
              <ItemThumb item={i} className="h-4/5 w-4/5" />
            </button>
          ))}
          {!items.length && <span className="text-xs text-muted self-center">Nothing here yet{label === 'Tops' ? '. Add pieces in Add clothing.' : ''}</span>}
        </div>
        <button onClick={() => step(1)} disabled={locked} aria-label={`Next ${label}`} className="h-12 w-8 grid place-items-center disabled:opacity-30"><ChevronRight size={18} /></button>
      </div>
    </div>
  );
}

function BaseSetup({ onStart }: { onStart: () => void }) {
  return (
    <Card>
      <h2 className="text-2xl">Your dressing room</h2>
      <p className="text-sm mt-1">Outfits are built on a photo of <b>you</b>, not a mannequin. Take one full-body photo first:</p>
      <ul className="text-sm mt-2 space-y-1 list-disc pl-5">
        <li>Fitted, simple clothes (like shorts and a sports bra, or a fitted tank and shorts), whatever you’re comfortable in.</li>
        <li>Stand straight, facing the camera, arms slightly away from your body.</li>
        <li>Plain wall behind you if you can. Use the timer and prop your phone at chest height.</li>
      </ul>
      <Button variant="primary" className="mt-3" onClick={onStart}><Camera size={16} /> Take my base photo</Button>
      <p className="text-xs text-muted mt-2">🔒 Stays private on your phone. Replace or delete it any time. No AI, nothing uploaded for processing.</p>
      <Badge className="mt-2">Live pose guidance: coming soon</Badge>
    </Card>
  );
}

// ── Saved outfits ───────────────────────────────────────────
export function OutfitsTracker() {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<Outfit | null>(null);
  const list = [...s.outfits].sort((a, b) => Number(!!b.fav) - Number(!!a.fav) || (a.scheduled ?? '9').localeCompare(b.scheduled ?? '9') || b.createdAt - a.createdAt);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {list.map((o) => (
          <Card key={o.id} className="!p-2">
            <button className="w-full" onClick={() => setEdit(o)} aria-label={`Open ${o.name}`}><Doll picks={outfitItems(s, o)} className="h-48" /></button>
            <div className="flex items-center gap-1 mt-1"><b className="flex-1 truncate text-sm">{o.name}</b>{o.fav && <Heart size={13} className="fill-current text-accent" />}</div>
            {o.scheduled && <div className="text-[11px] text-muted">Planned {fmtDate(o.scheduled)}</div>}
            <div className="grid grid-cols-2 gap-1 mt-1.5">
              <Button size="sm" onClick={() => go('dress', o.id)}>Edit</Button>
              <Button size="sm" variant="primary" onClick={() => { act((st: AppState) => logWorn(st, today, Object.values(o.items).filter(Boolean) as string[], { outfitId: o.id })); toast(`Wearing ${o.name} today`, 'good'); }}>Wear</Button>
            </div>
          </Card>
        ))}
      </div>
      {!list.length && <Empty icon="🪞" title="No saved outfits" body="Build one in the dressing room and save it." />}
      <AddButton onClick={() => go('dress')}>Build an outfit</AddButton>
      {edit && <FormSheet title={edit.name} value={edit} onClose={() => setEdit(null)} fields={[{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'scheduled', label: 'Planned for', type: 'date' }, { key: 'photoId', label: 'Photo of the real outfit', type: 'photo' }, { key: 'fav', label: 'Favourite', type: 'toggle' }]}
        onSave={(o) => act(A.upsert, 'outfits', o)} onDelete={() => act(A.remove, 'outfits', edit.id)} />}
    </div>
  );
}

// ── OOTD history ────────────────────────────────────────────
export function OotdHistoryTracker() {
  const s = useApp();
  const [tab, setTab] = useState<'log' | 'photos'>('log');
  const days = [...s.ootdLog].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'log', label: 'Outfits worn' }, { value: 'photos', label: 'Photo diary' }]} />
      {tab === 'photos' ? <div className="mt-3"><PhotoDiary kind="ootd" /></div> : (
        <div className="mt-3 space-y-2">
          {days.map((d) => {
            const items = d.itemIds.map((id) => s.closet.find((i) => i.id === id)).filter((x): x is ClothingItem => !!x);
            const o = d.outfitId ? s.outfits.find((x) => x.id === d.outfitId) : undefined;
            return (
              <Card key={d.id} className="!p-3">
                <div className="flex items-center gap-2"><b className="flex-1">{fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>{o && <Badge>{o.name}</Badge>}
                  <button aria-label="Remove this log" onClick={() => askConfirm('Remove this outfit log? Wear counts stay as they are.', () => act(A.remove, 'ootdLog', d.id))} className="h-8 w-8 grid place-items-center text-muted"><Trash2 size={14} /></button></div>
                <div className="flex gap-1.5 mt-2 overflow-x-auto no-scrollbar">{items.map((i) => <div key={i.id} className="h-14 w-14 shrink-0 rounded-xl bg-surface2 grid place-items-center" title={itemName(i)}><ItemThumb item={i} className="h-4/5 w-4/5" /></div>)}</div>
              </Card>
            );
          })}
          {!days.length && <Empty icon="📸" title="Nothing logged yet" body="Tap “Wear it today” on an outfit, or add a photo in the photo diary." />}
        </div>
      )}
    </div>
  );
}

// ── Laundry ─────────────────────────────────────────────────
export function LaundryTracker() {
  const s = useApp();
  const set = (ids: string[], to: Laundry) => { act((st: AppState) => { for (const i of st.closet) if (ids.includes(i.id)) i.laundry = to; }); toast(`${ids.length} item${ids.length === 1 ? '' : 's'} → ${LAUNDRY.find((l) => l.value === to)!.label.toLowerCase()}`, 'good'); };
  const next: Record<Laundry, Laundry> = { clean: 'worn', worn: 'dirty', dirty: 'washing', washing: 'clean' };
  return (
    <div>
      {LAUNDRY.map((l) => {
        const items = s.closet.filter((i) => i.laundry === l.value);
        return (
          <Section key={l.value} title={`${l.label} · ${items.length}`}>
            {items.length > 0 && l.value !== 'clean' && (
              <div className="flex gap-2 mb-2">
                {l.value === 'dirty' && <Button size="sm" onClick={() => set(items.map((i) => i.id), 'washing')}>All into the wash</Button>}
                <Button size="sm" variant="primary" onClick={() => set(items.map((i) => i.id), 'clean')}><Sparkles size={14} /> All clean</Button>
              </div>
            )}
            <div className="flex gap-1.5 flex-wrap">
              {items.map((i) => (
                <button key={i.id} type="button" onClick={() => set([i.id], next[i.laundry])} title={`Tap to move to ${next[i.laundry]}`} aria-label={`${itemName(i)}: ${l.label}. Tap for ${next[i.laundry]}`}
                  className="h-16 w-16 rounded-xl border-2 bg-surface2 grid place-items-center" style={{ borderColor: l.color + '99' }}>
                  <ItemThumb item={i} className="h-4/5 w-4/5" />
                </button>
              ))}
              {!items.length && <span className="text-sm text-muted">Nothing here.</span>}
            </div>
          </Section>
        );
      })}
      <p className="text-xs text-muted mt-3">Tap a piece to move it along: clean → worn → dirty → in the laundry → clean.</p>
    </div>
  );
}

// ── Storage spots ───────────────────────────────────────────
export function StorageTracker() {
  const s = useApp();
  const [edit, setEdit] = useState<StorageSpot | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const spot = open ? s.closetSpots.find((x) => x.id === open) : undefined;
  const KINDS = [{ value: 'wardrobe', label: '🚪 Wardrobe' }, { value: 'drawer', label: '🗄️ Drawer' }, { value: 'shelf', label: '📚 Shelf' }, { value: 'box', label: '📦 Box' }, { value: 'bag', label: '👜 Bag' }, { value: 'other', label: '📍 Other' }];
  return (
    <div>
      <ListCard>{s.closetSpots.map((x) => <Row key={x.id} onClick={() => setOpen(x.id)} leading={<span className="text-xl">{KINDS.find((k) => k.value === x.kind)?.label.split(' ')[0]}</span>} title={x.name} sub={`${s.closet.filter((i) => i.locationId === x.id).length} items${x.parentId ? ` · in ${s.closetSpots.find((p) => p.id === x.parentId)?.name ?? '…'}` : ''}`} />)}</ListCard>
      {!s.closetSpots.length && <Empty icon="🗄️" title="No storage spots yet" body="Add your drawers, shelves and boxes, then assign clothes to them." />}
      <AddButton onClick={() => setEdit({ id: uid('sp'), name: '', kind: 'drawer' })}>Add a spot</AddButton>
      <p className="text-xs text-muted mt-3">Later, each spot can be paired with an NFC tag and a light to help you find things. Not needed now.</p>
      {edit && <FormSheet title={edit.name || 'Storage spot'} value={edit} onClose={() => setEdit(null)} validate={(x) => (x.name.trim() ? null : 'Name it, e.g. “Top drawer”.')}
        fields={[{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'kind', label: 'Kind', type: 'chips', options: KINDS }, ...(s.closetSpots.some((x) => x.id !== edit.id) ? [{ key: 'parentId', label: 'Inside (optional)', type: 'select', options: [{ value: '', label: 'Nothing' }, ...s.closetSpots.filter((x) => x.id !== edit.id).map((x) => ({ value: x.id, label: x.name }))] } as FieldSpec<StorageSpot>] : [])]}
        onSave={(x) => act(A.upsert, 'closetSpots', x)} onDelete={s.closetSpots.some((x) => x.id === edit.id) ? () => act((st: AppState) => { st.closetSpots = st.closetSpots.filter((x) => x.id !== edit.id); for (const i of st.closet) if (i.locationId === edit.id) delete i.locationId; }) : undefined} />}
      <Sheet open={!!spot} onClose={() => setOpen(null)} title={spot?.name ?? ''}>
        {spot && <>
          <div className="grid grid-cols-4 gap-1.5">{s.closet.filter((i) => i.locationId === spot.id).map((i) => <div key={i.id} className="aspect-square rounded-xl bg-surface2 grid place-items-center" title={itemName(i)}><ItemThumb item={i} className="h-4/5 w-4/5" /></div>)}</div>
          {!s.closet.some((i) => i.locationId === spot.id) && <p className="text-sm text-muted">Nothing assigned yet. In the closet, select pieces and “Move to…”.</p>}
          <Button block className="mt-3" onClick={() => { setEdit(spot); setOpen(null); }}>Rename or edit</Button>
        </>}
      </Sheet>
    </div>
  );
}

void Unlock; void ImagePlus; void loadPhoto;
