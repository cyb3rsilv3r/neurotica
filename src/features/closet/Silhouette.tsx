// Generic colour-matched silhouettes, so manually logged clothes still look
// like clothes. Drawn in a 100×100 box; filled with the item's colour.
import type { ClothingItem } from '../../core/types';
import { catOf } from '../../core/closet';

const P: Record<string, string> = {
  tshirt: 'M30 14l12-6h16l12 6 16 12-9 13-9-5v56H32V34l-9 5-9-13z',
  tank: 'M36 8h8c2 7 10 7 12 0h8l-2 22c6 4 8 10 8 18v42H30V48c0-8 2-14 8-18z',
  crop: 'M30 18l12-6h16l12 6 14 12-8 11-8-4v21H32V37l-8 4-8-11z',
  shirt: 'M30 12l12-5 8 8 8-8 12 5 16 16-9 11-7-5v56H30V34l-7 5-9-11zM50 15v75',
  sweater: 'M28 14l14-6h16l14 6 12 30-8 4-8-22v66H32V26l-8 22-8-4z',
  hoodie: 'M28 18l10-6c2-8 22-8 24 0l10 6 12 28-8 4-8-20v62H32V30l-8 20-8-4zM42 14c2 8 14 8 16 0',
  jeans: 'M28 6h44l4 88H56L50 34l-6 60H24z',
  trousers: 'M30 6h40l6 88H57L50 30l-7 64H24z',
  shorts: 'M26 20h48l6 44H56l-6-22-6 22H20z',
  skirt: 'M32 16h36l14 66H18z',
  leggings: 'M33 6h34l-2 88h-11L50 30l-4 64H35z',
  dress: 'M38 6h8c1 6 7 6 8 0h8l-2 24 22 62H18l22-62z',
  jumpsuit: 'M36 6h8c2 6 10 6 12 0h8l-2 30 6 58H54L50 52l-4 42H34l6-58z',
  jacket: 'M28 12l14-6 8 10 8-10 14 6 12 32-8 4-8-20v62H54V26l-4-4-4 4v64H32V28l-8 20-8-4z',
  coat: 'M28 10l14-6 8 10 8-10 14 6 10 30-8 4-6-16v68H24V28l-6 16-8-4z',
  shoe: 'M10 58c0-10 6-16 14-16 8 0 14 8 24 10s30 4 38 10c6 4 6 12 0 14H10z',
  boot: 'M28 10h24v40c10 2 26 6 32 12 4 6 2 14-4 14H22c-4 0-6-4-6-8V36c0-12 4-18 12-26z',
  heel: 'M14 70c4-14 14-22 26-20 10 2 22 10 34 10 8 0 12 6 10 12H66l-4 14h-6l2-14H20z',
  cap: 'M20 56c0-22 12-34 30-34s30 12 30 34zM80 56c8 0 12 4 12 8H50',
  beanie: 'M22 66c0-30 12-46 28-46s28 16 28 46zM18 66h64v12H18z',
  hat: 'M8 66c10-4 22-6 42-6s32 2 42 6c-10 6-26 8-42 8S18 72 8 66zM30 62c0-20 8-32 20-32s20 12 20 32',
  bag: 'M22 40h56l6 46H16zM36 40c0-14 6-22 14-22s14 8 14 22',
  jewel: 'M50 20c-16 0-28 14-28 30s12 30 28 30 28-14 28-30-12-30-28-30zm0 8c12 0 20 10 20 22s-8 22-20 22-20-10-20-22 8-22 20-22z',
  belt: 'M6 42h88v16H6zM42 38h18v24H42z',
  glasses: 'M8 46h84v6H8zM12 46c0 10 6 16 16 16s16-6 16-16zM56 46c0 10 6 16 16 16s16-6 16-16z',
  scarf: 'M30 12h40v28l-8 54H52l4-50H44l4 50H38l-8-54z',
};
const SUB: Record<string, string> = {
  'T-shirt': 'tshirt', 'Tank top': 'tank', 'Crop top': 'crop', Shirt: 'shirt', Blouse: 'shirt', Sweater: 'sweater', Hoodie: 'hoodie',
  Jeans: 'jeans', Trousers: 'trousers', Shorts: 'shorts', Skirt: 'skirt', Leggings: 'leggings', Dress: 'dress', Jumpsuit: 'jumpsuit',
  Jacket: 'jacket', Coat: 'coat', Cardigan: 'jacket', Blazer: 'jacket', Trainers: 'shoe', Boots: 'boot', Heels: 'heel', Sandals: 'heel', Flats: 'shoe',
  Cap: 'cap', Beanie: 'beanie', Hat: 'hat', Headwrap: 'beanie', Bag: 'bag', Jewellery: 'jewel', Belt: 'belt', Glasses: 'glasses', Watch: 'jewel', Scarf: 'scarf',
};
const CAT_DEFAULT: Record<string, string> = { tops: 'tshirt', bottoms: 'trousers', full: 'dress', outer: 'jacket', shoes: 'shoe', head: 'cap', acc: 'bag' };

/** Darker outline for any fill colour. */
function shade(hex: string, k = 0.55) {
  const n = parseInt(hex.replace('#', ''), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  const f = lum < 0.25 ? 1.8 : k; const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

export function silhouettePath(i: Pick<ClothingItem, 'category' | 'sub'>) { return P[SUB[i.sub ?? ''] ?? CAT_DEFAULT[catOf(i.category).id] ?? 'tshirt']; }

export function Silhouette({ item, className, style, stretch }: { item: Pick<ClothingItem, 'category' | 'sub' | 'color'>; className?: string; style?: React.CSSProperties; stretch?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={className} style={style} aria-hidden preserveAspectRatio={stretch ? 'none' : 'xMidYMid meet'}>
      <path d={silhouettePath(item)} fill={item.color} stroke={shade(item.color)} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" fillRule="evenodd" />
    </svg>
  );
}
