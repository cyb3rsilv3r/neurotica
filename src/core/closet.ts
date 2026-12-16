// Closet rules: categories → body slot, laundry, wear logging, and where
// each slot sits on a body (fractions of the base photo's height).
import type { AppState, ClosetSlot, ClothingItem, DateKey, Laundry, Outfit, Placement } from './types';

export const CATEGORIES: { id: string; label: string; slot: ClosetSlot; subs: string[] }[] = [
  { id: 'tops', label: 'Tops', slot: 'top', subs: ['T-shirt', 'Tank top', 'Crop top', 'Shirt', 'Blouse', 'Sweater', 'Hoodie'] },
  { id: 'bottoms', label: 'Bottoms', slot: 'bottom', subs: ['Jeans', 'Trousers', 'Shorts', 'Skirt', 'Leggings'] },
  { id: 'full', label: 'Dresses & jumpsuits', slot: 'full', subs: ['Dress', 'Jumpsuit'] },
  { id: 'outer', label: 'Outerwear', slot: 'outer', subs: ['Jacket', 'Coat', 'Cardigan', 'Blazer'] },
  { id: 'shoes', label: 'Shoes', slot: 'shoes', subs: ['Trainers', 'Boots', 'Heels', 'Sandals', 'Flats'] },
  { id: 'head', label: 'Headwear', slot: 'head', subs: ['Cap', 'Beanie', 'Hat', 'Headwrap'] },
  { id: 'acc', label: 'Accessories', slot: 'accessory', subs: ['Bag', 'Jewellery', 'Belt', 'Glasses', 'Watch', 'Scarf'] },
];
export const catOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
export const slotOf = (i: Pick<ClothingItem, 'category'>) => catOf(i.category).slot;

/** Builder rows, top to bottom. */
export const SLOTS: { slot: ClosetSlot; label: string }[] = [
  { slot: 'head', label: 'Headwear' }, { slot: 'outer', label: 'Outerwear' }, { slot: 'top', label: 'Tops' }, { slot: 'full', label: 'Dresses' },
  { slot: 'bottom', label: 'Bottoms' }, { slot: 'shoes', label: 'Shoes' }, { slot: 'accessory', label: 'Accessories' },
];

/** Default placement over a standing, front-facing body (centre x/y, width as fraction of photo width). */
export const DEFAULT_PLACEMENT: Record<ClosetSlot, Placement> = {
  head: { x: 0.5, y: 0.075, w: 0.24 }, top: { x: 0.5, y: 0.3, w: 0.54 }, outer: { x: 0.5, y: 0.34, w: 0.62 },
  full: { x: 0.5, y: 0.45, w: 0.56 }, bottom: { x: 0.5, y: 0.66, w: 0.42 }, shoes: { x: 0.5, y: 0.945, w: 0.42 }, accessory: { x: 0.8, y: 0.5, w: 0.2 },
};
/** Silhouette shape on the doll: width/height ratio and a nudge for short pieces. */
const FIT: Record<string, { aspect: number; y?: number; w?: number }> = {
  Jeans: { aspect: 0.48 }, Trousers: { aspect: 0.48 }, Leggings: { aspect: 0.45 }, Shorts: { aspect: 1.2, y: 0.5, w: 0.42 }, Skirt: { aspect: 0.95, y: 0.54, w: 0.46 },
  Dress: { aspect: 0.64 }, Jumpsuit: { aspect: 0.42, y: 0.55 }, Coat: { aspect: 0.62, y: 0.4 }, 'Crop top': { aspect: 1.3, y: 0.27 },
  Trainers: { aspect: 2.4 }, Boots: { aspect: 1.5, y: 0.92 }, Heels: { aspect: 2.2 }, Sandals: { aspect: 2.4 }, Flats: { aspect: 2.4 },
};
const SLOT_ASPECT: Record<ClosetSlot, number> = { head: 1.3, top: 1, outer: 0.9, full: 0.64, bottom: 0.48, shoes: 2.4, accessory: 1 };
/** Where a piece sits when you haven't moved it yourself. */
export function placementFor(i: Pick<ClothingItem, 'category' | 'sub' | 'placement'>): Placement & { aspect: number } {
  const slot = catOf(i.category).slot; const f = FIT[i.sub ?? ''] ?? {};
  const d = DEFAULT_PLACEMENT[slot];
  return { ...d, ...(f.y != null ? { y: f.y } : {}), ...(f.w != null ? { w: f.w } : {}), ...(i.placement ?? {}), aspect: f.aspect ?? SLOT_ASPECT[slot] };
}

/** Vertical band of the base photo each slot covers when you crop an on-body photo. */
export const BODY_BAND: Record<ClosetSlot, [number, number]> = {
  head: [0, 0.16], top: [0.14, 0.5], outer: [0.12, 0.6], full: [0.14, 0.9], bottom: [0.44, 0.9], shoes: [0.86, 1], accessory: [0.2, 0.8],
};
/** Draw order: lower first. */
export const LAYER: Record<ClosetSlot, number> = { bottom: 1, shoes: 2, full: 3, top: 4, outer: 5, head: 6, accessory: 7 };

export const LAUNDRY: { value: Laundry; label: string; color: string }[] = [
  { value: 'clean', label: 'Clean', color: '#78b68c' }, { value: 'worn', label: 'Worn', color: '#d6ac60' },
  { value: 'dirty', label: 'Dirty', color: '#ec7474' }, { value: 'washing', label: 'In the laundry', color: '#6c8ebf' },
];
export const available = (i: ClothingItem) => i.laundry === 'clean' || i.laundry === 'worn';

export const COLORS: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#1f1b1d' }, { name: 'White', hex: '#f4f1ea' }, { name: 'Grey', hex: '#8d8a8c' }, { name: 'Cream', hex: '#e8dcc3' },
  { name: 'Brown', hex: '#7a5235' }, { name: 'Beige', hex: '#cdb38f' }, { name: 'Red', hex: '#c0333f' }, { name: 'Wine', hex: '#6e1e2b' },
  { name: 'Pink', hex: '#e9a1b8' }, { name: 'Orange', hex: '#e07a3c' }, { name: 'Yellow', hex: '#e9c64a' }, { name: 'Green', hex: '#4f8a5b' },
  { name: 'Olive', hex: '#6f7440' }, { name: 'Blue', hex: '#3c6fb4' }, { name: 'Denim', hex: '#4a6a91' }, { name: 'Navy', hex: '#22305a' }, { name: 'Purple', hex: '#7b5aa6' },
];

export const itemName = (i: ClothingItem) => i.name || [i.colorName, (i.sub ?? catOf(i.category).label).toLowerCase()].filter(Boolean).join(' ') || 'Item';

/** Logging an outfit as worn: +1 wear and last-worn for each piece, and they become “worn”. Previewing/saving never does this. */
export function logWorn(s: AppState, date: DateKey, itemIds: string[], extra: { outfitId?: string; photoId?: string; note?: string } = {}) {
  const ids = [...new Set(itemIds)];
  for (const id of ids) {
    const it = s.closet.find((x) => x.id === id); if (!it) continue;
    it.wears = (it.wears ?? 0) + 1;
    if (!it.lastWorn || it.lastWorn < date) it.lastWorn = date;
    if (it.laundry === 'clean') it.laundry = 'worn';
  }
  s.ootdLog.push({ id: `ootd-${Date.now().toString(36)}`, date, itemIds: ids, ...extra });
}

export const outfitItems = (s: AppState, o: Outfit) => Object.values(o.items).map((id) => s.closet.find((i) => i.id === id)).filter((x): x is ClothingItem => !!x);
