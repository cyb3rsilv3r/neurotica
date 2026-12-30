// Habit garden: a plant per habit, grown from the real check-in history.
//  • Each check-in on a scheduled day grows one leaf.
//  • A branch with `perBranch` healthy leaves (7 by default) bears produce
//    and earns one harvest for the fridge. Then a new branch starts.
//  • Rest days (not scheduled) and paused days change nothing.
//  • Breaking a streak drops the newest produce. Each further miss browns
//    a leaf; a branch whose leaves are all brown falls off. The plant itself
//    never dies.
//  • Coming back restores brown leaves first, then grows new ones.
// Harvests are recorded permanently in state; this file only works out
// what the plant looks like now.
import type { AppState, DateKey, GardenState, Habit, Harvest, PlantCfg } from '../../core/types';
import { act, getState, now as clock } from '../../store/store';
import { addDays, dateKey } from '../../core/time';
import { occursOn } from '../../core/schedule';
import { uid } from '../../core/ids';

export type Kind = 'fruit' | 'veg' | 'flower';
export const PRODUCE: Record<string, { emoji: string; name: string; kind: Kind; leaf: string }> = {
  strawberry: { emoji: '🍓', name: 'Strawberries', kind: 'fruit', leaf: '#5e9b4e' }, lemon: { emoji: '🍋', name: 'Lemons', kind: 'fruit', leaf: '#4f8a4a' },
  cherry: { emoji: '🍒', name: 'Cherries', kind: 'fruit', leaf: '#5b8f45' }, blueberry: { emoji: '🫐', name: 'Blueberries', kind: 'fruit', leaf: '#4e8657' },
  orange: { emoji: '🍊', name: 'Oranges', kind: 'fruit', leaf: '#4a8648' }, peach: { emoji: '🍑', name: 'Peaches', kind: 'fruit', leaf: '#63984c' },
  apple: { emoji: '🍎', name: 'Apples', kind: 'fruit', leaf: '#548f45' }, grapes: { emoji: '🍇', name: 'Grapes', kind: 'fruit', leaf: '#5a8a3e' },
  mango: { emoji: '🥭', name: 'Mangoes', kind: 'fruit', leaf: '#4c8a49' }, kiwi: { emoji: '🥝', name: 'Kiwis', kind: 'fruit', leaf: '#5b9250' },
  pineapple: { emoji: '🍍', name: 'Pineapples', kind: 'fruit', leaf: '#5f8f3d' }, watermelon: { emoji: '🍉', name: 'Watermelons', kind: 'fruit', leaf: '#4d8a45' },
  tomato: { emoji: '🍅', name: 'Tomatoes', kind: 'veg', leaf: '#5a9246' }, pepper: { emoji: '🌶️', name: 'Chillies', kind: 'veg', leaf: '#4e8f40' },
  carrot: { emoji: '🥕', name: 'Carrots', kind: 'veg', leaf: '#6aa04a' }, aubergine: { emoji: '🍆', name: 'Aubergines', kind: 'veg', leaf: '#558c48' },
  corn: { emoji: '🌽', name: 'Corn', kind: 'veg', leaf: '#6a9a40' }, broccoli: { emoji: '🥦', name: 'Broccoli', kind: 'veg', leaf: '#4f8a44' },
  cucumber: { emoji: '🥒', name: 'Cucumbers', kind: 'veg', leaf: '#4f9146' }, avocado: { emoji: '🥑', name: 'Avocados', kind: 'veg', leaf: '#4c8541' },
  pumpkin: { emoji: '🎃', name: 'Pumpkins', kind: 'veg', leaf: '#5b8f3f' }, bellpepper: { emoji: '🫑', name: 'Peppers', kind: 'veg', leaf: '#4f8e44' },
  sunflower: { emoji: '🌻', name: 'Sunflowers', kind: 'flower', leaf: '#5d9443' }, tulip: { emoji: '🌷', name: 'Tulips', kind: 'flower', leaf: '#5a9a52' },
  rose: { emoji: '🌹', name: 'Roses', kind: 'flower', leaf: '#4c8645' }, hibiscus: { emoji: '🌺', name: 'Hibiscus', kind: 'flower', leaf: '#4f8f48' },
  blossom: { emoji: '🌸', name: 'Cherry blossom', kind: 'flower', leaf: '#6b9a55' }, daisy: { emoji: '🌼', name: 'Daisies', kind: 'flower', leaf: '#5f9a48' },
  lotus: { emoji: '🪷', name: 'Lotus', kind: 'flower', leaf: '#4f8a55' }, hyacinth: { emoji: '🪻', name: 'Hyacinths', kind: 'flower', leaf: '#5a9150' },
};
export const PERIODS: [PlantCfg['period'], string][] = [['forever', 'No end'], ['month', 'One month'], ['3m', '3 months'], ['6m', '6 months'], ['year', 'One year']];
const MONTHS: Record<PlantCfg['period'], number> = { forever: 0, month: 1, '3m': 3, '6m': 6, year: 12 };

const garden = (s: AppState): GardenState => s.garden && 'plants' in s.garden && s.garden.plants ? s.garden : { plants: {}, harvests: [] };
const active = (s: AppState) => s.habits.filter((h) => !h.archived);

/** A produce type no other active habit is using. */
export function freeProduce(s: AppState, exceptHabit?: string, prefer?: string): string {
  const used = new Set(active(s).filter((h) => h.id !== exceptHabit).map((h) => garden(s).plants[h.id]?.produce).filter(Boolean));
  if (prefer && PRODUCE[prefer] && !used.has(prefer)) return prefer;
  return Object.keys(PRODUCE).find((k) => !used.has(k)) ?? 'strawberry';
}

/** The plant settings for a habit (defaults if never set). */
export function cfgOf(h: Habit, s: AppState = getState()): PlantCfg {
  const g = garden(s);
  return g.plants[h.id] ?? { produce: freeProduce(s, h.id, s.garden?.fruit?.[h.id]), perBranch: 7, period: 'forever', start: h.schedule.start, pauses: [] };
}

export function setPlant(habitId: string, patch: Partial<PlantCfg>) {
  act((s: AppState) => {
    const h = s.habits.find((x) => x.id === habitId); if (!h) return;
    const g = (s.garden = garden(s) as GardenState);
    g.plants ??= {}; g.harvests ??= [];
    g.plants[habitId] = { ...cfgOf(h, s), ...patch };
  });
}

/** Start of the current growing season for this plant. */
export function cycleStart(cfg: PlantCfg, today: DateKey): DateKey {
  const m = MONTHS[cfg.period]; if (!m) return cfg.start;
  const [y, mo, d] = cfg.start.split('-').map(Number);
  let k = 0; let cur = cfg.start;
  for (;;) { const next = dateKey(+new Date(y, mo - 1 + m * (k + 1), d)); if (next > today) return cur; cur = next; k++; if (k > 600) return cur; }
}
export const isPaused = (cfg: PlantCfg, d: DateKey) => cfg.pauses.some((p) => d >= p.from && (!p.to || d <= p.to));

export interface Branch { healthy: number; brown: number; produce: boolean; done: boolean }
export interface Growth { branches: Branch[]; earned: DateKey[]; streak: number; paused: boolean; cycle: DateKey; checkins: number }

/** Replay the check-in history to work out what the plant looks like today. Pure. */
export function grow(h: Habit, cfg: PlantCfg, completions: AppState['completions'], today: DateKey): Growth {
  const cycle = cycleStart(cfg, today);
  const N = Math.max(1, cfg.perBranch);
  const branches: Branch[] = [];
  const earned: DateKey[] = [];
  let streak = 0; let checkins = 0;
  const growing = () => { let b = branches[branches.length - 1]; if (!b || b.done) { b = { healthy: 0, brown: 0, produce: false, done: false }; branches.push(b); } return b; };
  const from = cycle > h.schedule.start ? cycle : h.schedule.start;
  for (let d = from, i = 0; d <= today && i < 4000; d = addDays(d, 1), i++) {
    if (!occursOn(h.schedule, d) || isPaused(cfg, d)) continue;
    const done = !!completions[`habit:${h.id}@${d}`];
    if (d === today && !done) break; // today isn't missed yet
    if (done) {
      checkins++; streak++;
      const hurt = [...branches].reverse().find((b) => b.brown > 0);
      if (hurt) { hurt.brown--; hurt.healthy++; continue; }
      const b = growing(); b.healthy++;
      if (b.healthy >= N) { b.done = true; b.produce = true; earned.push(d); }
    } else {
      const hadStreak = streak > 0; streak = 0;
      const withProduce = [...branches].reverse().find((b) => b.produce);
      if (hadStreak && withProduce) { withProduce.produce = false; continue; }
      const leafy = [...branches].reverse().find((b) => b.healthy > 0);
      if (!leafy) continue;
      leafy.healthy--; leafy.brown++;
      if (leafy.healthy === 0) branches.splice(branches.indexOf(leafy), 1); // all brown: it falls off
    }
  }
  return { branches: branches.filter((b) => b.healthy + b.brown > 0), earned, streak, paused: isPaused(cfg, today), cycle, checkins };
}

export const growthOf = (h: Habit, s: AppState = getState(), today = dateKey(clock())) => grow(h, cfgOf(h, s), s.completions, today);

/**
 * Record newly earned harvests. Earned produce stays in the fridge for good;
 * the only thing undone is a harvest earned today by a tick that was then
 * taken back (correcting a mistake).
 */
export function reconcileHarvests(s: AppState, today = dateKey(clock())): { add: Harvest[]; removeIds: string[] } {
  const add: Harvest[] = []; const removeIds: string[] = [];
  const all = garden(s).harvests ?? [];
  for (const h of active(s)) {
    const cfg = cfgOf(h, s); const g = grow(h, cfg, s.completions, today);
    const mine = all.filter((x) => x.habitId === h.id && x.cycle === g.cycle).sort((a, b) => a.date.localeCompare(b.date));
    for (let i = mine.length; i < g.earned.length; i++) add.push({ id: uid('hv'), habitId: h.id, produce: cfg.produce, date: g.earned[i], cycle: g.cycle });
    if (g.earned.length < mine.length) for (const x of mine.slice(g.earned.length)) if (x.date === today) removeIds.push(x.id);
  }
  return { add, removeIds };
}
export function applyHarvests(s: AppState) {
  const { add, removeIds } = reconcileHarvests(s);
  if (!add.length && !removeIds.length) return;
  const g = (s.garden = garden(s) as GardenState); g.plants ??= {}; g.harvests ??= [];
  g.harvests = [...g.harvests.filter((x) => !removeIds.includes(x.id)), ...add];
}

/** Monthly baskets: only months where something was harvested. */
export function baskets(s: AppState) {
  const by = new Map<string, Harvest[]>();
  for (const x of garden(s).harvests ?? []) { const k = x.date.slice(0, 7); (by.get(k) ?? by.set(k, []).get(k)!).push(x); }
  return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, items]) => ({ month, items }));
}
