// First-run setup. Every step is skippable; skipping gives the minimal
// setup (routines, tasks, habits, apartment at level 1). Everything here
// can be changed later in Phone → How neurotic are we?
import { useState } from 'react';
import { MODULES, type Level } from '../../supabase/functions/_shared/modules.ts';
import type { Accountability, Gamification, Planning } from '../../supabase/functions/_shared/personalize.ts';
import { Button, Card, Chips, cx } from '../ui/kit';
import { completeOnboarding, isBuilt, skipOnboarding } from '.';
import { byRoom, Dial, DIAL_TITLE, Preview, ROOM_LABEL } from './ui';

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

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [mods, setMods] = useState<string[]>(MODULES.filter((m) => m.inMinimalSetup).map((m) => m.id));
  const [level, setLevel] = useState<Level>(2);
  const [acc, setAcc] = useState<Accountability>(1);
  const [plan, setPlan] = useState<Planning>('flexible');
  const [game, setGame] = useState<Gamification>('balanced');
  const [previewId, setPreviewId] = useState('skincare');
  const toggle = (id: string) => setMods((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const finish = () => completeOnboarding({ modules: mods, level, accountability: acc, planning: plan, gamification: game });
  const groups = byRoom();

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
            <p className="text-muted mt-2">As simple as you need. As neurotic as you want.</p>
            <p className="text-sm text-muted mt-4">A few quick choices so your apartment fits how you actually live. Takes about a minute, and you can change all of it later.</p>
          </div>
        )}

        {step === 1 && (
          <div className="pt-6">
            <h1 className="text-2xl font-semibold">What do you want help with?</h1>
            <p className="text-sm text-muted">Pick as few or as many as you like. Turning one off later never deletes anything. “Coming soon” ones switch on automatically when they’re built.</p>
            {Object.entries(groups).map(([room, ms]) => (
              <div key={room} className="mt-4">
                <div className="text-xs font-bold uppercase tracking-wide text-muted mb-2">{ROOM_LABEL[room] ?? room}</div>
                <div className="grid grid-cols-2 gap-2">
                  {ms.map((m) => (
                    <button key={m.id} type="button" aria-pressed={mods.includes(m.id)} onClick={() => toggle(m.id)}
                      className={cx('text-left rounded-2xl border-2 p-3 transition', mods.includes(m.id) ? 'border-accent bg-accent/10' : 'border-line bg-surface')}>
                      <div className="font-semibold"><span aria-hidden>{m.icon}</span> {m.name}</div>
                      {!isBuilt(m.id) && <div className="inline-block text-[10px] font-bold uppercase tracking-wide rounded-full bg-surface2 text-muted px-2 py-0.5 mt-1">Coming soon</div>}
                      <div className="text-xs text-muted mt-0.5 line-clamp-2">{m.description}</div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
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
            <p className="text-muted mt-2">{mods.length} module{mods.length === 1 ? '' : 's'} on · level {level}</p>
            <p className="text-sm text-muted mt-3">Having a rough day? Phone → How neurotic are we? has a simplicity mode that tidies everything down for a while without changing your settings.</p>
          </div>
        )}
      </div>

      <div className="fixed bottom-0 inset-x-0 bg-bg/95 border-t-2 border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-xl flex gap-2">
          {step === 0 ? <Button onClick={skipOnboarding} className="flex-1">Skip, keep it minimal</Button> : <Button onClick={() => setStep(step - 1)} className="flex-1">Back</Button>}
          {step < 4 ? <Button variant="primary" onClick={() => setStep(step + 1)} className="flex-1">{step === 0 ? 'Let’s go' : 'Next'}</Button> : <Button variant="primary" onClick={finish} className="flex-1">Move in</Button>}
        </div>
        {step > 0 && step < 4 && <button type="button" onClick={() => setStep(4)} className="block mx-auto mt-1 text-xs text-muted underline">Skip the rest</button>}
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
