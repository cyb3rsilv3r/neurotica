// Phone → How neurotic are we? ♡  — every personalisation control in one
// place. Nothing here edits or deletes tracked data.
import { useState } from 'react';
import { ChevronDown, RotateCcw, Star } from 'lucide-react';
import { LEVELS, type Level } from '../../supabase/functions/_shared/modules.ts';
import type { ResolvedModule } from '../../supabase/functions/_shared/personalize.ts';
import { askConfirm, Badge, Button, Card, Section, Segmented, Toggle, cx } from '../ui/kit';
import { toast } from '../store/store';
import { MODULES, isBuilt, resetPreferences, setItemPref, setModulePref, setPrefs, setSimplicity, usePersonal } from '.';
import { Dial, DIAL_TITLE, ROOM_LABEL } from './ui';
import { ACCOUNTABILITY, GAME_OPTS, PLANNING_OPTS, Pick } from './Onboarding';

export function PersonalizeTracker() {
  const P = usePersonal();
  const p = P.prefs;
  const essentialMods = MODULES.filter((m) => m.essentialReminders).map((m) => m.name.toLowerCase()).join(', ');
  return (
    <div>
      <Card>
        <div className="font-display text-lg font-semibold mb-2">{DIAL_TITLE}</div>
        <Dial value={p.defaultDetailLevel as Level} onChange={(l) => setPrefs({ defaultDetailLevel: l })} />
        <p className="text-xs text-muted mt-3">Modules with their own level keep it. Lowering the level only hides things; nothing you’ve logged is removed.</p>
      </Card>

      <Section title="Simplicity mode">
        <Card className={cx(P.simplicity && '!border-accent')}>
          <p className="text-sm text-muted">For low-energy days: fewer fields, fewer prompts, one-tap check-offs. Your settings stay exactly as they are.</p>
          {P.simplicity ? (
            <div className="mt-3">
              <Badge tone="accent">On{p.simplicityExpiresAt ? ` until ${new Date(p.simplicityExpiresAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ' until you turn it off'}</Badge>
              <Toggle checked={p.simplicityPausesEssential} label="Also quiet essential reminders" hint={`Includes ${essentialMods}. Off means those keep coming.`}
                onChange={(v) => (v ? askConfirm(`Pause ${essentialMods} reminders while simplicity mode is on? They’ll still be in your inbox.`, () => setPrefs({ simplicityPausesEssential: true })) : setPrefs({ simplicityPausesEssential: false }))} />
              <Button block onClick={() => setSimplicity('off')}>Turn off</Button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 mt-3">
              <Button onClick={() => setSimplicity('today')}>Today</Button>
              <Button onClick={() => setSimplicity({ hours: 72 })}>3 days</Button>
              <Button onClick={() => setSimplicity('until_off')}>Until off</Button>
            </div>
          )}
        </Card>
      </Section>

      <Section title="Style">
        <div className="space-y-3">
          <Pick title="Accountability" value={p.accountabilityLevel} options={ACCOUNTABILITY} onChange={(v) => setPrefs({ accountabilityLevel: v })} />
          <Pick title="Planning" value={p.planningLevel} options={PLANNING_OPTS} onChange={(v) => setPrefs({ planningLevel: v })} />
          <Pick title="Games and rewards" value={p.gamificationLevel} options={GAME_OPTS} onChange={(v) => setPrefs({ gamificationLevel: v })} />
          <Card><Toggle checked={p.reducedMotion} label="Reduce motion" hint="Fewer animations everywhere." onChange={(v) => setPrefs({ reducedMotion: v })} /></Card>
        </div>
      </Section>

      <Section title="Modules">
        <div className="space-y-2">{MODULES.map((m) => <ModuleRow key={m.id} r={P.module(m.id)} global={p.defaultDetailLevel as Level} />)}</div>
      </Section>

      <Section title="Start over">
        <Card>
          <p className="text-sm text-muted">Resets levels, styles and field choices to the defaults. Your modules stay on, and every record stays.</p>
          <Button block className="mt-2" onClick={() => askConfirm('Reset all personalisation to the defaults? Your records are not affected.', () => { resetPreferences('all'); toast('Back to defaults.', 'good'); })}><RotateCcw size={16} /> Reset to defaults</Button>
          <Button block variant="ghost" className="mt-1" onClick={() => setPrefs({ onboardingCompleted: false })}>Run setup again with Neura</Button>
          <Button block variant="ghost" className="mt-1" onClick={() => { try { localStorage.setItem('neurotica.manualSetup', '1'); } catch { /* */ } setPrefs({ onboardingCompleted: false }); }}>Click through the setup screens instead</Button>
        </Card>
      </Section>
    </div>
  );
}

function ModuleRow({ r, global }: { r: ResolvedModule; global: Level }) {
  const [open, setOpen] = useState(false);
  const [adv, setAdv] = useState(false);
  const d = r.def;
  const custom = !r.inherited;
  return (
    <Card className="!p-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex-1 flex items-center gap-2 text-left min-h-11">
          <span className="text-2xl" aria-hidden>{d.icon}</span>
          <span className="min-w-0">
            <span className="block font-semibold">{d.name}</span>
            <span className="block text-xs text-muted">{ROOM_LABEL[d.room] ?? d.room} · {!isBuilt(d.id) ? 'coming soon' : r.enabled ? `level ${r.detailLevel}${custom ? ' (custom)' : ''}` : 'off'}</span>
          </span>
          <ChevronDown size={18} className={cx('ml-auto text-muted transition', open && 'rotate-180')} />
        </button>
        <button type="button" role="switch" aria-checked={r.enabled} aria-label={`${d.name} on`} onClick={() => setModulePref(d.id, { enabled: !r.enabled })}
          className={cx('relative h-8 w-14 shrink-0 rounded-full border-2 transition', r.enabled ? 'bg-accent border-accent' : 'bg-surface2 border-line')}>
          <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', r.enabled ? 'left-[26px]' : 'left-0.5')} />
        </button>
      </div>
      {open && (
        <div className="mt-2 border-t-2 border-line pt-2">
          <p className="text-sm text-muted">{d.description}</p>
          {!r.enabled && <p className="text-xs text-muted mt-1">Off: nothing new is scheduled{d.essentialReminders ? ', except essential reminders already set up' : ''}. Past records are kept.</p>}
          <div className="mt-3">
            <Segmented size="sm" value={custom ? 'custom' : 'inherit'} onChange={(v) => setModulePref(d.id, { detail_level_override: v === 'inherit' ? null : (r.detailLevel as Level) })}
              options={[{ value: 'inherit', label: `Use my dial (${global})` }, { value: 'custom', label: 'Custom' }]} />
            {custom && <div className="mt-3"><Dial compact value={r.detailLevel} onChange={(l) => setModulePref(d.id, { detail_level_override: l })} /></div>}
          </div>
          <button type="button" onClick={() => setAdv(!adv)} className="mt-3 text-sm font-semibold text-accent underline">{adv ? 'Hide' : 'Show'} individual features & fields</button>
          {adv && <Advanced r={r} />}
        </div>
      )}
    </Card>
  );
}

function Advanced({ r }: { r: ResolvedModule }) {
  const lvlName = (l: number) => LEVELS.find((x) => x.level === l)?.name;
  const why = (reason: string, level: number) => (reason === 'module-off' ? 'module is off' : reason === 'essential' ? 'always on' : reason === 'quick' ? 'one-tap' : reason === 'override' ? 'your choice' : reason === 'opt-in' ? 'opt-in' : reason === 'gamification' ? 'games off' : reason === 'dependency' ? 'needs another feature' : reason === 'simplicity' ? 'simplicity mode' : `from ${lvlName(level)}`);
  return (
    <div className="mt-2">
      <div className="text-xs font-bold uppercase text-muted mt-2">Features</div>
      {Object.values(r.features).map((f) => (
        <Toggle key={f.def.id} checked={f.visible} disabled={f.reason === 'essential' || f.reason === 'quick'} label={f.def.label} hint={why(f.reason, f.def.level)}
          onChange={(v) => setItemPref(r.id, 'feature', f.def.id, { visibility_override: v })} />
      ))}
      {r.fields.length > 0 && <div className="text-xs font-bold uppercase text-muted mt-3">Fields</div>}
      {r.fields.map((f) => (
        <div key={f.def.id} className="flex items-center gap-1">
          <button type="button" aria-label={f.favorite ? `Unpin ${f.def.label}` : `Pin ${f.def.label}`} aria-pressed={f.favorite} onClick={() => setItemPref(r.id, 'field', f.def.id, { favorite: !f.favorite })} className="h-10 w-10 grid place-items-center">
            <Star size={16} className={f.favorite ? 'fill-accent text-accent' : 'text-muted'} />
          </button>
          <div className="flex-1"><Toggle checked={f.visible} disabled={f.reason === 'essential'} label={f.def.label} hint={why(f.reason, f.def.level)} onChange={(v) => setItemPref(r.id, 'field', f.def.id, { visibility_override: v })} /></div>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => { for (const it of [...Object.values(r.features).map((f) => ['feature', f.def.id] as const), ...r.fields.map((f) => ['field', f.def.id] as const)]) setItemPref(r.id, it[0], it[1], { visibility_override: null, favorite: false }); }}>
        <RotateCcw size={14} /> Reset this module’s choices
      </Button>
      <p className="text-xs text-muted mt-1">Pinned fields stay visible in simplicity mode. Hidden fields keep their saved values.</p>
    </div>
  );
}

/** Small banner shown app-wide while simplicity mode is on. */
export function SimplicityBanner() {
  const P = usePersonal();
  if (!P.simplicity) return null;
  return (
    <div className="simp-pill fixed z-30 left-1/2 -translate-x-1/2 bottom-3 mb-[env(safe-area-inset-bottom)] rounded-full bg-surface border-2 border-accent shadow-cozy pl-4 pr-1 py-1 flex items-center gap-2 text-sm">
      <span className="whitespace-nowrap">🫖 Simplicity mode</span>
      <Button size="sm" onClick={() => setSimplicity('off')}>End</Button>
    </div>
  );
}
