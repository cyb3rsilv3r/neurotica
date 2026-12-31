// ─────────────────────────────────────────────────────────────
// Homepage scene config. To swap the artwork:
//   1. Drop a new image in public/art/ (SVG, PNG or WebP).
//   2. Set `image`, `width` and `height` to its pixel/viewBox size.
//   3. Move each hotspot box (same units as width/height).
// Hotspots are converted to percentages, so they stay glued to the
// objects at every screen size. Turn on "Show hotspot outlines" in
// Phone → Appearance to line them up.
// ─────────────────────────────────────────────────────────────
import type { CategoryId } from '../core/types';

export interface Hotspot { cat: CategoryId; label: string; /** Open this page directly instead of the object's first page. */ tracker?: string; x: number; y: number; w: number; h: number; /** Where the name tag sits when labels are on. */ labelAt?: 'top' | 'bottom' | 'right' }

export const BEDROOM = {
  image: './art/bedroom.svg',
  /** Same room with the wall left empty, drawn over a wallpaper photo. */
  objectsImage: './art/bedroom-objects.svg',
  /** The wallpapered part of the wall, in art units (below the crown, above the wainscot). */
  wall: { y0: 34, y1: 740 },
  width: 4780,
  height: 1300,
  /** Where the room starts scrolled to on a phone (0–1 of the scrollable width). */
  initialScroll: 0,
  // Left to right, roughly in the order you'd reach for them.
  hotspots: [
    { cat: 'planning', label: 'Calendar', x: 325, y: 190, w: 255, h: 370, labelAt: 'top' },
    { cat: 'laptop', label: 'Laptop', x: 336, y: 570, w: 214, h: 140, labelAt: 'right' },
    { cat: 'wallet', label: 'Safe', x: 802, y: 836, w: 172, h: 150 },
    { cat: 'shopping', label: 'Shopping bag', x: 1112, y: 760, w: 160, h: 235 },
    { cat: 'plant', label: 'Window garden', tracker: 'garden', x: 1326, y: 134, w: 368, h: 486, labelAt: 'top' },
    { cat: 'bookshelf', label: 'Bookshelf', x: 1486, y: 640, w: 212, h: 340 },
    { cat: 'plant', label: 'Plant', tracker: 'plants', x: 1906, y: 420, w: 350, h: 630 },
    { cat: 'routines', label: 'Alarm clock', x: 2474, y: 670, w: 136, h: 145 },
    { cat: 'water', label: 'Water bottle', x: 2612, y: 600, w: 92, h: 205, labelAt: 'top' },
    { cat: 'pillbox', label: 'Pillbox', x: 2486, y: 900, w: 210, h: 120 },
    { cat: 'phone', label: 'Phone', x: 3076, y: 812, w: 124, h: 112 },
    { cat: 'pets', label: 'Pet bed', x: 2906, y: 1108, w: 300, h: 140 },
    { cat: 'fitness', label: 'Dumbbell', x: 3570, y: 670, w: 290, h: 390 },
    { cat: 'wardrobe', label: 'Wardrobe', x: 3960, y: 240, w: 300, h: 780 },
    { cat: 'mirror', label: 'Mirror', x: 4350, y: 395, w: 380, h: 640 },
  ] as Hotspot[],
};

/** Areas of the apartment for the bottom tabs (x ranges in art units). Art-independent: swap the image, keep these. */
export interface Zone { id: string; label: string; icon: string; x0: number; x1: number }
export const ZONES: Zone[] = [
  { id: 'desk', label: 'Desk', icon: '🗓️', x0: 0, x1: 1250 },
  { id: 'window', label: 'Window', icon: '🪟', x0: 1250, x1: 1850 },
  { id: 'care', label: 'Care', icon: '💊', x0: 1850, x1: 2800 },
  { id: 'lounge', label: 'Lounge', icon: '🛋️', x0: 2800, x1: 3500 },
  { id: 'dressing', label: 'Dressing', icon: '👗', x0: 3500, x1: 4780 },
];
