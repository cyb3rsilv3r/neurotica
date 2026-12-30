// First-run setup. Every step is skippable; skipping gives the minimal
// setup (routines, tasks, habits, apartment at level 1). Everything here
// can be changed later in Phone → How neurotic are we?
import { useState } from 'react';
import { MODULES, type Level } from '../../supabase/functions/_shared/modules.ts';
import type { Accountability, Gamification, Planning } from '../../supabase/functions/_shared/personalize.ts';
import { Button, Card, Chips, cx } from '../ui/kit';
import { completeOnboarding, isBuilt, skipOnboarding } from '.';
import { Dial, DIAL_TITLE, Preview } from './ui';
import { CATEGORIES, TRACKERS } from '../features/catalog';
import { SECTION_TABS } from '../ui/SectionPage';
import { TRACKER_MODULE } from '.';
import { loadExamples } from '../store/fresh';

/** Setup is by room object: one plain line each, every built feature on by default. */
const BLURB: Record<string, string> = {
  planning: 'Your planner: tasks, appointments and a timeline of your day.',
  laptop: 'Homework, study sessions and a focus timer.',
  wallet: 'Budget, expenses, bills, savings and what’s safe to spend.',
  shopping: 'Your shopping list and a wishlist of things for later.',
  bookshelf: 'Books, films and shows you’re on or want to get to.',
  plant: 'Watering reminders and care notes for real plants.',
  routines: 'Morning and night check-ins, routines, habits and alarms.',
  water: 'Glasses of water and a simple food log. No counting.',
  pillbox: 'Your meds and when to take them, logged when you do.',
  phone: 'Social plans and when you’re actually free.',
  pets: 'Feeding, walks, vet visits and supplies for your pets.',
  fitness: 'Planned workouts and a simple “did I move?”.',
  wardrobe: 'A photo diary of your outfits.',
  mirror: 'Skincare products and routines, hygiene and a skin diary.',
};
const objectModules = (cat: string) => {
  const ids = new Set([...TRACKERS.filter((t) => t.cat === cat).map((t) => t.id), ...(SECTION_TABS[cat as keyof typeof SECTION_TABS] ?? []).map((t) => t.id)]);
  return [...new Set([...ids].map((id) => TRACKER_MODULE[id]).filter((m): m is string => !!m && isBuilt(m)))];
};
let cached: { cat: string; emoji: string; object: string; blurb: string; modules: string[] }[] | null = null;
/** Built lazily: catalog ↔ settings import each other, so nothing here runs at load time. */
export const setupObjects = () => (cached ??= CATEGORIES.map((c) => ({ cat: c.id, emoji: c.emoji, object: c.object, blurb: BLURB[c.id] ?? c.blurb, modules: objectModules(c.id) })).filter((o) => o.modules.length));
/** Modules for the chosen objects, plus built ones no object owns (e.g. apartment). Unbuilt ones stay off until they exist. */
export function modulesFor(objs: string[]) {
  const owned = new Set(setupObjects().flatMap((o) => o.modules));
  const chosen = setupObjects().filter((o) => objs.includes(o.cat)).flatMap((o) => o.modules);
  const loose = MODULES.map((m) => m.id).filter((m) => isBuilt(m) && !owned.has(m));
  return [...new Set([...chosen, ...loose])];
}

const STEPS = ['Welcome', 'Modules', 'Detail', 'Style', 'Done'] as const;
export const ACCOUNTABILITY: { value: Accountability; label: string; hint: string }[] = [
  { value: 0, label: 'Gentle', hint: 'No missed marks. Just quiet reminders.' },
  { value: 1, label: 'Friendly', hint: 'Missed things show up, kindly.' },
  { value: 2, label: 'Firm', hint: 'Missed things stay visible until dealt with.' },
  { value: 3, label: 'Strict', hint: 'Streaks, strikes and escalating nudges.' },
];
export const PLANNING_OPTS: { value: Planning; label: string; hint: string }[] = [
  { value: 'spontaneous', label: 'Spontaneous', hint: 'Do it any time today.' },
  { value: 'flexible', label: 'Flexible', hint: 'Morning, afternoon, evening.' },
  { value: 'structured', label: 'Structured', hint: 'Set windows and deadlines.' },
  { value: 'highly_structured', label: 'Highly structured', hint: 'Exact times and time blocks.' },
];
export const GAME_OPTS: { value: Gamification; label: string; hint: string }[] = [
  { value: 'off', label: 'Off', hint: 'No points, no games.' },
  { value: 'minimal', label: 'Minimal', hint: 'Quiet progress, no prompts.' },
  { value: 'balanced', label: 'Balanced', hint: 'Coins, garden, a few quests.' },
  { value: 'full', label: 'Full', hint: 'Everything, with sparkle.' },
];

/** The default path: everything built is switched on and Neura does the setup by chatting. */
export function startNeuraSetup() {
  try { localStorage.removeItem('neurotica.manualSetup'); localStorage.setItem('neurotica.startSetup', '1'); localStorage.setItem('neurotica.tourDone', '1'); } catch { /* */ }
  completeOnboarding({ modules: modulesFor(setupObjects().map((o) => o.cat)), level: 2, accountability: 1, planning: 'flexible', gamification: 'balanced' });
}

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [objs, setObjs] = useState<string[]>(setupObjects().map((o) => o.cat));
  const [level, setLevel] = useState<Level>(2);
  const [acc, setAcc] = useState<Accountability>(1);
  const [plan, setPlan] = useState<Planning>('flexible');
  const [game, setGame] = useState<Gamification>('balanced');
  const [previewId, setPreviewId] = useState('skincare');
  const [demo, setDemo] = useState(false);
  const meetAssistant = startNeuraSetup;
  const finish = () => { if (demo) loadExamples(); completeOnboarding({ modules: modulesFor(objs), level, accountability: acc, planning: plan, gamification: game }); };

  return (
    <div className="fixed inset-0 z-[70] bg-bg overflow-y-auto">
      <div className="mx-auto max-w-xl px-5 pb-28 safe-top">
        <div className="flex items-center gap-1.5 pt-4" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => <span key={s} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-accent' : 'bg-line')} />)}
        </div>

        {step === 0 && (
          <div className="pt-10 text-center">
            <div className="text-6xl" aria-hidden>🛋️</div>
            <h1 className="text-3xl font-semibold mt-4">Welcome to Neurotica</h1>
            <p className="serif-italic text-xl text-accent mt-2">for people who find planning sexy</p>
            <p className="text-muted mt-1 text-sm">As simple as you need. As neurotic as you want.</p>
            <p className="text-sm text-muted mt-4">Neura, your assistant, will set everything up with you, one question at a time. No settings to figure out. Prefer to click through options yourself? That works too.</p>
          </div>
        )}

        {step === 1 && (
          <div className="pt-6">
            <h1 className="text-3xl">What should your room have?</h1>
            <p className="text-sm text-muted mt-1">Each object opens one part of Neurotica. They’re all on to start; tap any you don’t need. Nothing is deleted if you change your mind later.</p>
            <div className="grid grid-cols-2 gap-2 mt-4">
              {setupObjects().map((o) => {
                const on = objs.includes(o.cat);
                return (
                  <button key={o.cat} type="button" aria-pressed={on} onClick={() => setObjs((x) => (on ? x.filter((c) => c !== o.cat) : [...x, o.cat]))}
                    className={cx('text-left rounded-2xl border-2 p-3 transition flex flex-col', on ? 'border-accent bg-accent/10' : 'border-line bg-surface opacity-70')}>
                    <div className="flex items-center justify-between"><span className="text-2xl" aria-hidden>{o.emoji}</span><span className={cx('h-5 w-5 rounded-full border-2 grid place-items-center text-[11px] font-bold', on ? 'bg-accent border-accent text-white' : 'border-line')} aria-hidden>{on ? '✓' : ''}</span></div>
                    <div className="font-bold mt-1">{o.object}</div>
                    <div className="text-xs text-muted mt-0.5">{o.blurb}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted mt-3">The phone is always there for settings. Fine-tune single features any time in Phone → Settings → How neurotic are we?</p>
          </div>
        )}

        {step === 2 && (
          <div className="pt-6">
            <h1 className="text-2xl font-semibold">{DIAL_TITLE}</h1>
            <p className="text-sm text-muted mb-4">This sets how much detail you see by default. Each module can have its own level later.</p>
            <Dial value={level} onChange={setLevel} />
            <div className="mt-5 mb-2"><Chips value={previewId} onChange={setPreviewId} options={[{ value: 'skincare', label: '🧴 Skincare' }, { value: 'wardrobe', label: '👚 Wardrobe' }, { value: 'tasks', label: '✅ Tasks' }]} /></div>
            <Preview moduleId={previewId} level={level} />
          </div>
        )}

        {step === 3 && (
          <div className="pt-6 space-y-5">
            <h1 className="text-2xl font-semibold">Your style</h1>
            <Pick title="How firm should I be?" value={acc} options={ACCOUNTABILITY} onChange={setAcc} />
            <Pick title="How do you like to plan?" value={plan} options={PLANNING_OPTS} onChange={setPlan} />
            <Pick title="Games and rewards?" value={game} options={GAME_OPTS} onChange={setGame} />
            <p className="text-xs text-muted">Rewards never depend on how much you write down. One tap earns the same as a detailed log.</p>
          </div>
        )}

        {step === 4 && (
          <div className="pt-10 text-center">
            <div className="text-6xl" aria-hidden>🗝️</div>
            <h1 className="text-2xl font-semibold mt-4">Your place is ready</h1>
            <p className="text-muted mt-2">{objs.length} object{objs.length === 1 ? '' : 's'} in your room · detail level {level}</p>
            <label className="mt-5 flex items-center gap-3 rounded-2xl border-2 border-line bg-surface p-3 text-left cursor-pointer">
              <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} className="h-5 w-5 accent-[rgb(var(--accent))]" />
              <span><span className="font-bold block">Fill it with example stuff</span><span className="text-xs text-muted">To look around first. One tap clears it later. Leave off to start empty.</span></span>
            </label>
            <p className="text-sm text-muted mt-3">Having a rough day? Phone → How neurotic are we? has a simplicity mode that tidies everything down for a while without changing your settings.</p>
          </div>
        )}
      </div>

      <div className="fixed bottom-0 inset-x-0 bg-bg/95 border-t-2 border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-xl flex gap-2">
          {step === 0 ? <Button onClick={() => setStep(1)} className="flex-1">Set it up myself</Button> : <Button onClick={() => setStep(step - 1)} className="flex-1">Back</Button>}
          {step === 0 ? <Button variant="primary" onClick={meetAssistant} className="flex-1">Meet Neura</Button> : step < 4 ? <Button variant="primary" onClick={() => setStep(step + 1)} className="flex-1">Next</Button> : <Button variant="primary" onClick={finish} className="flex-1">Move in</Button>}
        </div>
        {step > 0 && step < 4 && <button type="button" onClick={() => setStep(4)} className="block mx-auto mt-1 text-xs text-muted underline">Skip the rest</button>}
        {step === 0 && <button type="button" onClick={skipOnboarding} className="block mx-auto mt-1 text-xs text-muted underline">Skip, keep it minimal</button>}
      </div>
    </div>
  );
}

export function Pick<T extends string | number>({ title, value, options, onChange }: { title: string; value: T; options: { value: T; label: string; hint: string }[]; onChange: (v: T) => void }) {
  return (
    <Card>
      <div className="font-semibold mb-2">{title}</div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={title}>
        {options.map((o) => (
          <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={cx('text-left rounded-2xl border-2 p-2.5', value === o.value ? 'border-accent bg-accent/10' : 'border-line')}>
            <div className="font-semibold text-sm">{o.label}</div><div className="text-xs text-muted">{o.hint}</div>
          </button>
        ))}
      </div>
    </Card>
  );
}
