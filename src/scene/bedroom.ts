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

export interface Hotspot { cat: CategoryId; label: string; x: number; y: number; w: number; h: number }

export const BEDROOM = {
  image: './art/bedroom.svg',
  width: 2300,
  height: 1300,
  /** Where the room starts scrolled to on a phone (0–1 of the scrollable width). */
  initialScroll: 0,
  hotspots: [
    { cat: 'planning', label: 'Calendar', x: 225, y: 190, w: 255, h: 370 },
    { cat: 'wallet', label: 'Wallet', x: 405, y: 620, w: 160, h: 100 },
    { cat: 'plant', label: 'Plant', x: 950, y: 420, w: 330, h: 630 },
    { cat: 'routines', label: 'Alarm clock', x: 1186, y: 672, w: 150, h: 140 },
    { cat: 'phone', label: 'Phone', x: 1580, y: 815, w: 135, h: 105 },
    { cat: 'mirror', label: 'Mirror', x: 1890, y: 395, w: 380, h: 520 },
  ] as Hotspot[],
};
