// One room object = one focused section. A short row of labelled icons
// along the top; only the selected tool is shown underneath. Up to five
// icons are visible, anything else sits under "More". Back goes to the
// bedroom, and the house icon is always top-right.
import { useState, type ComponentType } from 'react';
import {
  AlarmClock, BookMarked, BookOpen, Bell, CalendarClock, CalendarDays, CalendarHeart, Camera, ChartPie, ChevronLeft, Cloud, Coins, Droplets,
  Dumbbell, Ellipsis, Gift, GraduationCap, Grid3x3, Home, Inbox, Leaf, ListChecks, Moon, NotebookPen, Package, Palette, PawPrint, Pill, PiggyBank,
  Puzzle, Receipt, ShowerHead, Wallet, Link2, Compass, LayoutGrid, CalendarRange, Cherry, HeartHandshake, MessageCircleHeart, Bug, Target, Trophy, Star, Refrigerator, Plus, Heart, WashingMachine, Archive, Sunrise, Repeat, Settings, ShieldCheck, Shirt, ShoppingCart, SlidersHorizontal, Sparkles, Sprout, Stethoscope, Sun, Timer, Users, Utensils, Clapperboard,
  Hourglass, MapPin, type LucideProps,
} from 'lucide-react';
import type { CategoryId } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { TRACKERS, catMeta, trackerMeta } from '../features/catalog';
import { COMPONENTS } from '../features/registry';
import { usePersonal, TRACKER_MODULE, setModulePref, MODULES, isBuilt } from '../personal';
import { Button, Card, Empty, Sheet, cx } from './kit';
import { AreaSettings } from '../features/areaSettings';
import { FirstTip } from './Tip';
import { startTour } from './Tour';

type Icon = ComponentType<LucideProps>;
interface Tab { id: string; label: string; icon: Icon; color: string }
const T = (id: string, label: string, icon: Icon, color: string): Tab => ({ id, label, icon, color });

/** Tabs per section, in the order people reach for them. A tracker may also
 *  appear in a second section (same data, not a copy): shopping and savings
 *  show in the wallet as well as the shopping bag. */
export const SECTION_TABS: Partial<Record<CategoryId, Tab[]>> = {
  wallet: [T('budget', 'Budget', Wallet, '#c9894f'), T('transactions', 'Expenses', Coins, '#d9a441'), T('bills', 'Bills', Receipt, '#e8836b'), T('savings', 'Savings', PiggyBank, '#9d8bd1'), T('shopping', 'Shopping', ShoppingCart, '#6f9e5b'),
    T('safe', 'Safe to spend', ShieldCheck, '#5aa2c2'), T('wishlist', 'Wishlist', Gift, '#d98aa6'), T('subscriptions', 'Subscriptions', Repeat, '#d98aa6'), T('upcoming', 'Upcoming', CalendarClock, '#6c8ebf'), T('overview', 'Overview', ChartPie, '#c98f63')],
  shopping: [T('shopping', 'Shopping list', ShoppingCart, '#6f9e5b'), T('wishlist', 'Wishlist', Gift, '#9d8bd1')],
  routines: [T('briefing', 'Today', Sun, '#e9a23b'), T('routines', 'Routines', Repeat, '#9d8bd1'), T('guided', 'Do it with me', HeartHandshake, '#d05c70'), T('morning', 'Morning', Sunrise, '#e9a23b'), T('night', 'Night', Moon, '#6c7bbf'), T('habits', 'Habits', Sprout, '#6f9e5b'), T('alarms', 'Alarms', AlarmClock, '#e8836b'), T('prep', 'Getting ready', Sparkles, '#d98aa6'),
    T('journal', 'Journal', NotebookPen, '#c98f63'), T('colors', 'Colour of the day', Palette, '#d98aa6'), T('pixels', 'Year in pixels', Grid3x3, '#9d8bd1')],
  mirror: [T('products', 'Products', Package, '#c98f63'), T('skincare', 'Skincare', Sparkles, '#d98aa6'), T('hygiene', 'Hygiene', ShowerHead, '#5aa2c2'), T('skinphotos', 'Skin diary', Camera, '#9d8bd1')],
  water: [T('water', 'Hydration', Droplets, '#5aa2c2'), T('food', 'Food log', Utensils, '#e9a23b'), T('shopping', 'Shopping list', ShoppingCart, '#6f9e5b')],
  laptop: [T('homework', 'Homework', GraduationCap, '#6c8ebf'), T('study', 'Study planner', BookOpen, '#9d8bd1'), T('focus', 'Focus timer', Timer, '#e8836b')],
  bookshelf: [T('archive', 'Life archive', Archive, '#d05c70'), T('books', 'Books', BookMarked, '#9d8bd1'), T('movies', 'Media', Clapperboard, '#e8836b')],
  planning: [T('goals', 'Goals', Target, '#d05c70'), T('trophies', 'Trophy case', Trophy, '#d9a441'), T('month', 'This month', CalendarHeart, '#d98aa6'), T('year', 'This year', Star, '#d9a441'), T('bingo', 'Bingo', Grid3x3, '#9d8bd1'), T('actual', 'What I did', Timer, '#7fae6b'), T('weekly', 'Weekly reset', CalendarRange, '#d05c70'), T('calendar', 'Calendar', CalendarDays, '#e8836b'), T('social', 'Free-time', Link2, '#9d8bd1'), T('todos', 'To-dos', ListChecks, '#6f9e5b'), T('events', 'Appointments', Stethoscope, '#6c8ebf'), T('killtime', 'Kill Time', Hourglass, '#9d8bd1'), T('places', 'Places', MapPin, '#e8836b')],
  phone: [T('availability', 'Social', Users, '#d98aa6'), T('inbox', 'Notifications', Inbox, '#6c8ebf'), T('settings', 'Settings', Settings, '#8a7f99')],
  pillbox: [T('meds', 'Medication', Pill, '#d98aa6')], fitness: [T('workouts', 'Workouts', Dumbbell, '#7fae6b')], wardrobe: [T('closet', 'Closet', Shirt, '#c98f63'), T('closetadd', 'Add', Plus, '#7fae6b'), T('dress', 'Dressing room', Sparkles, '#d98aa6'), T('outfits', 'Saved outfits', Heart, '#d05c70'), T('ootd', 'OOTD', Camera, '#9d8bd1'), T('laundry', 'Laundry', WashingMachine, '#5aa2c2'), T('storage', 'Storage', Archive, '#c9a24a')],
  pets: [T('pets', 'Pets', PawPrint, '#9d8bd1')], chores: [T('chores', 'Chores', Sparkles, '#6aa6b8')], plant: [T('garden', 'Fruits', Cherry, '#e0445b'), T('fridge', 'Harvest fridge', Refrigerator, '#6c8ebf'), T('plants', 'Plants', Leaf, '#6f9e5b')],
};
/** Phone settings live behind one "Settings" icon so the phone isn't a wall of switches. */
const SETTINGS: Tab[] = [
  T('assistant', 'Neura, your assistant', MessageCircleHeart, '#d05c70'), T('personalize', 'How neurotic are we? ♡', SlidersHorizontal, '#9d8bd1'), T('areasettings', 'Settings for each area', LayoutGrid, '#d9a441'), T('account', 'Account & sync', Cloud, '#6c8ebf'), T('calendars', 'Calendar links', Link2, '#7fae6b'), T('reminders', 'Reminders', Bell, '#e9a23b'),
  T('alarmsettings', 'Alarm settings', AlarmClock, '#e8836b'), T('appearance', 'Appearance', Palette, '#d98aa6'), T('trackers', 'Trackers', Puzzle, '#6f9e5b'), T('general', 'General', Settings, '#8a7f99'), T('feedback', 'Test notes 🐞', Bug, '#8a7f99'),
];
const PRIMARY = 5;
export const ICON_FOR = (id: string): Tab | undefined => Object.values(SECTION_TABS).flat().find((t) => t!.id === id) ?? SETTINGS.find((t) => t.id === id);

function useVisible() {
  const s = useApp(); const P = usePersonal();
  return (id: string) => {
    if (id === 'settings') return true;
    const t = trackerMeta(id); if (!t) return false;
    return !!t.required || (s.settings.enabledTrackers[id] !== false && (TRACKER_MODULE[id] == null || P.enabled(TRACKER_MODULE[id]!)));
  };
}

export function SectionPage({ cat, tracker, param, openDev }: { cat: CategoryId; tracker?: string; param?: string; openDev: () => void }) {
  const meta = catMeta(cat);
  const visible = useVisible();
  const every = SECTION_TABS[cat] ?? TRACKERS.filter((t) => t.cat === cat).map((t) => T(t.id, t.title, Sparkles, meta.color));
  const all = every.filter((t) => visible(t.id));
  // Tools here whose module is switched off: offer them, quietly, instead of hiding them for good.
  const offMods = [...new Set(every.filter((t) => !visible(t.id)).map((t) => TRACKER_MODULE[t.id]).filter((m): m is string => !!m && isBuilt(m)))];
  const remembered = (() => { try { return sessionStorage.getItem(`sec.${cat}`) ?? undefined; } catch { return undefined; } })();
  const inSettings = !!tracker && SETTINGS.some((t) => t.id === tracker);
  const current = (inSettings ? 'settings' : tracker && all.some((t) => t.id === tracker) ? tracker : undefined) ?? (remembered && all.some((t) => t.id === remembered) ? remembered : undefined) ?? all[0]?.id;
  const [more, setMore] = useState(false);
  const [gear, setGear] = useState(false);
  const pick = (id: string) => { try { sessionStorage.setItem(`sec.${cat}`, id); } catch { /* */ } setMore(false); act(A.go, { view: 'tracker', cat, tracker: id }); };
  const nPrimary = cat === 'wardrobe' ? 6 : PRIMARY; // the closet has six everyday tools
  const primary = all.slice(0, nPrimary), extra = all.slice(nPrimary);
  const extraActive = extra.some((t) => t.id === current);
  const C = inSettings ? COMPONENTS[tracker!] : current && current !== 'settings' ? COMPONENTS[current] : null;
  const shownTracker = inSettings ? tracker! : current;
  const sub = inSettings ? SETTINGS.find((t) => t.id === tracker)?.label : undefined;

  return (
    <div className={`min-h-full sec-bg sec-${cat}`}>
      <div className="sticky top-0 z-30 safe-top bg-bg/90 backdrop-blur border-b-2 border-line">
        <div className="mx-auto max-w-2xl flex items-center gap-2 px-3 h-14">
          <button onClick={() => (inSettings ? pick('settings') : cat === 'planning' ? act(A.openCategory, 'planning') : act(A.home))} className="flex items-center gap-0.5 h-10 pr-3 pl-1 rounded-xl font-bold text-muted hover:bg-surface2" aria-label={inSettings ? 'Back to settings' : cat === 'planning' ? 'Back to planner' : 'Back to bedroom'}><ChevronLeft size={22} />{inSettings ? 'Settings' : cat === 'planning' ? 'Planner' : 'Bedroom'}</button>
          <h1 className="flex-1 text-center text-[1.55rem] truncate" style={{ color: meta.color }}>{sub ?? meta.title}</h1>
          {cat !== 'phone' && <button onClick={() => setGear(true)} className="h-10 w-10 grid place-items-center rounded-xl text-muted hover:bg-surface2" aria-label={`${meta.object} settings`}><Settings size={20} /></button>}
          <button onClick={() => act(A.home)} className="h-10 w-10 grid place-items-center rounded-xl text-muted hover:bg-surface2" aria-label="Home: bedroom"><Home size={21} /></button>
        </div>
        {all.length > 1 && !inSettings && (
          <nav aria-label={`${meta.title} sections`} className="mx-auto max-w-2xl flex justify-center gap-1 px-2 pb-2">
            {primary.map((t) => <NavIcon key={t.id} tab={t} active={t.id === current} onClick={() => pick(t.id)} narrow={primary.length + (extra.length ? 1 : 0) > 5} />)}
            {extra.length > 0 && <NavIcon tab={T('more', 'More', Ellipsis, meta.color)} active={extraActive || more} onClick={() => setMore((m) => !m)} narrow={primary.length + 1 > 5} />}
          </nav>
        )}
        {more && (
          <div className="mx-auto max-w-2xl px-3 pb-3 grid grid-cols-2 gap-2">
            {extra.map((t) => <ListButton key={t.id} tab={t} active={t.id === current} onClick={() => pick(t.id)} />)}
          </div>
        )}
      </div>
      <Sheet open={gear} onClose={() => setGear(false)} title={`${meta.object} settings`}><AreaSettings cat={cat} /></Sheet>
      <div className="mx-auto max-w-2xl px-4 pt-4 pb-24">
        {all.length > 0 && offMods.length > 0 && !inSettings && (
          <div className="mb-3 flex flex-wrap gap-1.5 items-center text-xs text-muted">
            <span>Also in here:</span>
            {offMods.map((m) => <button key={m} type="button" onClick={() => setModulePref(m, { enabled: true })} className="rounded-full border-2 border-dashed border-line px-2.5 min-h-8 font-bold">+ {MODULES.find((x) => x.id === m)?.name ?? m}</button>)}
          </div>
        )}
        {!all.length ? <SwitchedOff cat={cat} />
          : current === 'settings' && !inSettings ? (
            <div className="grid gap-2">
              {SETTINGS.map((t) => <ListButton key={t.id} tab={t} active={false} onClick={() => act(A.go, { view: 'tracker', cat, tracker: t.id })} big />)}
              <ListButton tab={T('tour', 'Take the tour again', Compass, '#d05c70')} active={false} onClick={() => { act(A.home); setTimeout(startTour, 300); }} big />
              <SummaryNote />
            </div>
          ) : C ? <><FirstTip key={`tip:${shownTracker}`} tracker={shownTracker!} /><C key={`${shownTracker}:${param ?? ''}`} param={param} openDev={openDev} /></> : <Empty icon="🤔" title="Not found" />}
      </div>
    </div>
  );
}

function NavIcon({ tab, active, onClick, narrow }: { tab: Tab; active: boolean; onClick: () => void; narrow?: boolean }) {
  const I = tab.icon;
  return (
    <button type="button" onClick={onClick} aria-pressed={active} aria-label={tab.label}
      className={cx('group flex flex-col items-center gap-1 min-h-[3.6rem] pt-1 rounded-2xl', narrow ? 'w-[3.3rem]' : 'w-[4.4rem]')}>
      <span className={cx('h-10 w-10 grid place-items-center rounded-2xl transition-all duration-300', active ? 'text-white scale-105' : 'bg-surface2 group-hover:bg-surface')}
        style={active ? { background: `linear-gradient(160deg, ${tab.color}cc, ${tab.color})`, boxShadow: `0 0 0 2px ${tab.color}22, 0 0 14px 2px ${tab.color}66, 0 6px 14px -6px ${tab.color}` } : { color: tab.color }}>
        <I size={20} strokeWidth={2} />
      </span>
      <span className={cx('text-[11px] leading-tight text-center line-clamp-2', active ? 'font-bold text-ink' : 'font-semibold text-muted')}>{tab.label}</span>
    </button>
  );
}

function ListButton({ tab, active, onClick, big }: { tab: Tab; active: boolean; onClick: () => void; big?: boolean }) {
  const I = tab.icon;
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cx('flex items-center gap-3 rounded-2xl border-2 text-left bg-surface', big ? 'p-3 min-h-14' : 'p-2.5 min-h-12', active ? 'border-accent' : 'border-line')}>
      <span className="h-9 w-9 shrink-0 grid place-items-center rounded-xl" style={{ background: tab.color + '22', color: tab.color }}><I size={18} /></span>
      <span className="font-bold text-sm">{tab.label}</span>
    </button>
  );
}

function SummaryNote() { return <p className="text-xs text-muted mt-2 px-1">Your data stays on this device until you sign in under Account &amp; sync.</p>; }

/** A section whose modules are all off: one tap turns them back on. Nothing was deleted. */
function SwitchedOff({ cat }: { cat: CategoryId }) {
  const meta = catMeta(cat);
  const mods = [...new Set(TRACKERS.filter((t) => t.cat === cat).map((t) => TRACKER_MODULE[t.id]).filter((m): m is string => !!m))];
  const names = mods.map((m) => MODULES.find((x) => x.id === m)?.name ?? m);
  return (
    <Card className="text-center">
      <CalendarHeart className="mx-auto" size={34} style={{ color: meta.color }} />
      <h2 className="text-2xl mt-1">{meta.title} is switched off</h2>
      <p className="text-sm text-muted mt-1">Turn it on to start using it here. You can switch it off again any time; nothing gets deleted.</p>
      {mods.length > 0 && <Button variant="primary" className="mt-3" onClick={() => mods.forEach((m) => setModulePref(m, { enabled: true }))}>Turn on {names.join(' & ')}</Button>}
    </Card>
  );
}
