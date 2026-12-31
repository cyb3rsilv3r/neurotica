// ─────────────────────────────────────────────────────────────
// Homepage scene config: the apartment you swipe through.
//
// Artwork and function are kept apart, so a new background (or furniture,
// wall colours, decorations later) is a new SCENE with its own hotspot
// boxes; what each object opens stays the same.
//
// To swap the artwork:
//   1. Drop the image in public/art/ (PNG or WebP keeps pixel art crisp).
//   2. Set `image`, `width` and `height` to its pixel size.
//   3. Move each hotspot box and label anchor (same pixel units).
// Boxes become percentages of the rendered image, so they stay glued to
// the objects at every screen size. Turn on "Show hotspot outlines" in
// Phone → Appearance to line them up.
// ─────────────────────────────────────────────────────────────
import type { CategoryId } from '../core/types';

/** Which room-wide count shows as a badge on an object. */
export type BadgeKey = 'planning' | 'routines' | 'phone' | 'pillbox' | 'pets';

export interface Hotspot {
  /** Stable id for the object (art-independent). */
  id: string;
  label: string;
  /** What it opens: the area (hub), and optionally one tool inside it. No tracker = the area's own front page. */
  cat: CategoryId; tracker?: string;
  /** Tap box, in art pixels. */
  x: number; y: number; w: number; h: number;
  /** Where the label's centre sits, in art pixels. Omit for an object that shares another's label. */
  label_at?: { x: number; y: number };
  badge?: BadgeKey;
  /** A drawn prop layered over the art (changes with your data), e.g. the chores bin. */
  sprite?: 'bin';
}

export interface Zone { id: string; label: string; icon: string; x0: number; x1: number }

export interface Scene {
  image: string;
  /** The same art with the wallpaper cut out, drawn over your own wallpaper photo. */
  objectsImage?: string;
  /** The wallpapered part of the wall (top to the rail), in art pixels. */
  wall: { y0: number; y1: number };
  width: number; height: number;
  /** Render style: 'pixelated' keeps hard pixel edges when the art is scaled up. */
  rendering: 'pixelated' | 'auto';
  /** Area the room opens on. */
  startZone: string;
  hotspots: Hotspot[];
  zones: Zone[];
}

/** The default starter apartment (2172×724). */
export const APARTMENT: Scene = {
  image: './art/apartment.webp',
  objectsImage: './art/apartment-objects.webp',
  wall: { y0: 0, y1: 436 },
  width: 2172,
  height: 724,
  rendering: 'auto',
  startZone: 'bedroom',
  // Left to right. Where boxes overlap, the later (smaller) one sits on top.
  hotspots: [
    // ── Desk ──
    { id: 'calendar', label: 'Calendar', cat: 'planning', tracker: 'calendar', x: 62, y: 188, w: 126, h: 152, label_at: { x: 125, y: 172 } },
    { id: 'corkboard', label: 'Corkboard', cat: 'shopping', tracker: 'wishlist', x: 202, y: 206, w: 210, h: 168, label_at: { x: 307, y: 190 } },
    { id: 'lamp', label: 'Focus', cat: 'laptop', tracker: 'focus', x: 20, y: 340, w: 134, h: 116, label_at: { x: 92, y: 326 } },
    { id: 'notebook', label: 'Planner', cat: 'planning', x: 104, y: 456, w: 146, h: 60, label_at: { x: 176, y: 528 }, badge: 'planning' },
    { id: 'laptop', label: 'Academics', cat: 'laptop', tracker: 'homework', x: 276, y: 414, w: 138, h: 100, label_at: { x: 345, y: 528 } },
    { id: 'drawers', label: 'Journal', cat: 'routines', tracker: 'journal', x: 316, y: 536, w: 104, h: 100, label_at: { x: 368, y: 584 } },
    { id: 'drawers-left', label: 'Journal', cat: 'routines', tracker: 'journal', x: 12, y: 528, w: 100, h: 110 },
    // ── Library ──
    { id: 'shelves-top', label: 'Books', cat: 'bookshelf', tracker: 'books', x: 430, y: 250, w: 207, h: 112, label_at: { x: 533, y: 306 } },
    { id: 'tv', label: 'Watchlist', cat: 'bookshelf', tracker: 'movies', x: 440, y: 366, w: 184, h: 134, label_at: { x: 531, y: 432 } },
    { id: 'shelves-bottom', label: 'Media', cat: 'bookshelf', tracker: 'archive', x: 430, y: 516, w: 207, h: 122, label_at: { x: 533, y: 578 } },
    { id: 'bookcase', label: 'Achievements', cat: 'planning', tracker: 'goals', x: 644, y: 266, w: 100, h: 252, label_at: { x: 694, y: 250 } },
    { id: 'safe', label: 'Finances', cat: 'wallet', x: 652, y: 520, w: 82, h: 100, label_at: { x: 693, y: 640 } },
    // ── Bedroom ──
    { id: 'window', label: 'Weather', cat: 'routines', tracker: 'briefing', x: 768, y: 104, w: 482, h: 284, label_at: { x: 1000, y: 140 } },
    { id: 'plant', label: 'Habits', cat: 'plant', tracker: 'garden', x: 960, y: 262, w: 104, h: 136, label_at: { x: 1012, y: 250 } },
    { id: 'bed', label: 'Routines', cat: 'routines', tracker: 'routines', x: 862, y: 416, w: 342, h: 276, label_at: { x: 1022, y: 640 }, badge: 'routines' },
    { id: 'cat', label: 'Pet', cat: 'pets', x: 958, y: 486, w: 118, h: 70, label_at: { x: 1016, y: 474 }, badge: 'pets' },
    { id: 'water', label: 'Water', cat: 'water', tracker: 'water', x: 752, y: 400, w: 52, h: 112, label_at: { x: 770, y: 394 } },
    { id: 'meds', label: 'Medication', cat: 'pillbox', x: 804, y: 420, w: 52, h: 92, label_at: { x: 826, y: 362 }, badge: 'pillbox' },
    { id: 'nightstand-left', label: 'Check-in', cat: 'routines', tracker: 'night', x: 750, y: 518, w: 112, h: 120 },
    { id: 'phone', label: 'Social', cat: 'phone', tracker: 'availability', x: 1210, y: 432, w: 66, h: 84, label_at: { x: 1243, y: 420 }, badge: 'phone' },
    { id: 'nightstand', label: 'Check-in', cat: 'routines', tracker: 'night', x: 1183, y: 520, w: 118, h: 114, label_at: { x: 1242, y: 590 } },
    // ── Lifestyle ──
    { id: 'wardrobe', label: 'Closet', cat: 'wardrobe', x: 1306, y: 230, w: 272, h: 406, label_at: { x: 1442, y: 216 } },
    { id: 'freezer', label: 'Harvest', cat: 'plant', tracker: 'fridge', x: 1584, y: 300, w: 150, h: 126, label_at: { x: 1659, y: 364 } },
    { id: 'fridge', label: 'Food', cat: 'water', tracker: 'food', x: 1584, y: 428, w: 150, h: 206, label_at: { x: 1659, y: 530 } },
    { id: 'bin', label: 'Chores', cat: 'chores', tracker: 'chores', x: 1556, y: 576, w: 50, h: 66, label_at: { x: 1581, y: 562 }, sprite: 'bin' },
    { id: 'mirror', label: 'Self-care', cat: 'mirror', x: 1746, y: 290, w: 134, h: 346, label_at: { x: 1813, y: 462 } },
    // ── Fitness ──
    { id: 'bands', label: 'Stretching', cat: 'fitness', tracker: 'workouts', x: 1920, y: 300, w: 194, h: 122, label_at: { x: 2017, y: 286 } },
    { id: 'rack', label: 'Workouts', cat: 'fitness', tracker: 'workouts', x: 1898, y: 440, w: 254, h: 122, label_at: { x: 2025, y: 428 } },
    { id: 'mat', label: 'Activity', cat: 'fitness', tracker: 'workouts', x: 1872, y: 634, w: 298, h: 40, label_at: { x: 1950, y: 660 } },
    { id: 'kettlebell', label: 'Progress', cat: 'planning', tracker: 'goals', x: 2040, y: 560, w: 70, h: 76, label_at: { x: 2096, y: 550 } },
  ],
  zones: [
    { id: 'desk', label: 'Desk', icon: '📚', x0: 0, x1: 425 },
    { id: 'library', label: 'Library', icon: '📺', x0: 425, x1: 748 },
    { id: 'bedroom', label: 'Bedroom', icon: '🛏️', x0: 748, x1: 1302 },
    { id: 'lifestyle', label: 'Lifestyle', icon: '🪞', x0: 1302, x1: 1890 },
    { id: 'fitness', label: 'Fitness', icon: '🏋️', x0: 1890, x1: 2172 },
  ],
};

/** Silver's own decorated room (same furniture layout, her decorations). Owner account only. */
export const SILVER: Scene = {
  ...APARTMENT,
  image: './art/silver.webp',
  objectsImage: undefined, // no cut-out wall for this art yet, so the wallpaper photo is off here
  hotspots: APARTMENT.hotspots.map((h) =>
    h.id === 'window' ? { ...h, y: 104, h: 186, label_at: { x: 1000, y: 132 } }
    : h.id === 'plant' ? { ...h, label: 'Habits', x: 752, y: 290, w: 518, h: 116, label_at: { x: 1012, y: 300 } }
    : h),
};
export const SCENES: Record<string, Scene> = { starter: APARTMENT, silver: SILVER };
/** Which room someone sees: their chosen one, else Silver's room for the owner account, else the starter. */
export function sceneFor(sceneId: string | undefined, owner: boolean): Scene {
  return (sceneId && SCENES[sceneId]) || (owner ? SILVER : APARTMENT);
}
// Older names, kept so nothing else has to change (starter layout: same boxes and zones in every scene).
export const SCENE: Scene = APARTMENT;
export const BEDROOM = SCENE;
export const ZONES = SCENE.zones;
