// Guided "do it with me" sessions: one step at a time, progress saved
// in the app state (so you can leave and come back), shared by the
// assistant and the screens.
import type { AppState, GuidedSession, GuidedStep, GuidedTemplate } from '../../core/types';
import { act, getState, now as clock } from '../../store/store';
import { uid } from '../../core/ids';
import { matchScore } from '../../assistant/parse';
import { TEMPLATES, genericSteps } from './templates';

const ensure = (s: AppState) => (s.guided ??= { custom: [] });
export const allTemplates = (s: AppState = getState()): GuidedTemplate[] => [...(s.guided?.custom ?? []), ...TEMPLATES];

/** Best template for something like "laundry" or "clean my room". */
export function findTemplate(q: string, s: AppState = getState()): GuidedTemplate | undefined {
  const syn: [RegExp, string][] = [[/wash(ing)? clothes|laundry/i, 'g-laundry'], [/room|bedroom|tidy|clean up/i, 'g-tidy-room'], [/dish|washing up/i, 'g-dishes'], [/kitchen/i, 'g-kitchen'], [/shower|bath/i, 'g-shower'],
    [/teeth|face/i, 'g-teeth'], [/get(ting)? ready|leave the house|dressed/i, 'g-ready'], [/cook|meal|dinner|lunch|food/i, 'g-cook'], [/study|homework|revise|exam/i, 'g-study'], [/errand|shopping trip/i, 'g-errands'], [/email|admin|bills|paperwork/i, 'g-admin'], [/bed|wind down|sleep/i, 'g-bedtime']];
  const custom = (s.guided?.custom ?? []).map((t) => ({ t, sc: matchScore(q, t.name) })).filter((x) => x.sc >= 0.5).sort((a, b) => b.sc - a.sc)[0];
  if (custom) return custom.t;
  const id = syn.find(([re]) => re.test(q))?.[1];
  return id ? TEMPLATES.find((t) => t.id === id) : undefined;
}

export function startGuidedSession(src: { template?: GuidedTemplate; name?: string; steps?: GuidedStep[]; taskId?: string }): GuidedSession {
  const name = src.template?.name ?? src.name ?? 'Task';
  const steps = (src.template?.steps ?? src.steps ?? genericSteps(name)).map((x) => ({ ...x, status: 'todo' as const }));
  const g: GuidedSession = { id: uid('gs'), name, icon: src.template?.icon ?? '✨', templateId: src.template?.id, taskId: src.taskId, steps, index: 0, startedAt: clock() };
  act((s: AppState) => { ensure(s).active = g; });
  return g;
}

const upd = (f: (g: GuidedSession, s: AppState) => void) => act((s: AppState) => { const g = s.guided?.active; if (g) f(g, s); });
const nextOpen = (g: GuidedSession, from: number) => { for (let i = from; i < g.steps.length; i++) if (g.steps[i].status === 'todo') return i; return g.steps.length; };

export const guidedDone = () => upd((g) => { if (g.steps[g.index]) g.steps[g.index].status = 'done'; g.index = nextOpen(g, g.index + 1); g.timerEndsAt = undefined; g.stuckCount = 0; });
export const guidedSkip = () => upd((g) => { if (g.steps[g.index]) g.steps[g.index].status = 'skipped'; g.index = nextOpen(g, g.index + 1); g.timerEndsAt = undefined; });
export const guidedBack = () => upd((g) => { for (let i = g.index - 1; i >= 0; i--) if (g.steps[i]) { g.steps[i].status = 'todo'; g.index = i; break; } });
/** Replace the current step with smaller ones. */
export const guidedSmaller = () => upd((g) => {
  const cur = g.steps[g.index]; if (!cur) return;
  const parts = cur.smaller?.length ? cur.smaller : [`Get set up for: ${cur.title.toLowerCase()}`, `Do just 2 minutes of it`, `Finish it off`];
  const mins = cur.minutes ? Math.max(1, Math.round(cur.minutes / parts.length)) : undefined;
  g.steps.splice(g.index, 1, ...parts.map((t) => ({ title: t, minutes: mins, status: 'todo' as const })));
  g.stuckCount = (g.stuckCount ?? 0) + 1;
});
export const guidedTimer = (min: number | null, label?: string) => upd((g) => { g.timerEndsAt = min ? clock() + min * 60_000 : undefined; g.timerLabel = label; });
export const guidedMinimize = (m: boolean) => upd((g) => { g.minimized = m; });
export const guidedStop = () => act((s: AppState) => { if (s.guided) delete s.guided.active; });
/** Finish: tick the linked task if there was one. */
export function guidedFinish() {
  const g = getState().guided?.active; if (!g) return;
  act((s: AppState) => {
    if (g.taskId) { const t = s.tasks.find((x) => x.id === g.taskId); if (t) s.completions[`task:${t.id}@${t.repeat && t.repeat.kind !== 'none' ? new Date(clock()).toISOString().slice(0, 10) : 'once'}`] = { at: clock() } as never; }
    if (s.guided) delete s.guided.active;
  });
}
export function saveCustomTemplate(t: Omit<GuidedTemplate, 'id' | 'custom'> & { id?: string }) {
  const id = t.id ?? uid('gt');
  act((s: AppState) => { const c = ensure(s).custom; const i = c.findIndex((x) => x.id === id); const v = { ...t, id, custom: true }; if (i >= 0) c[i] = v; else c.unshift(v); });
  return id;
}
export const deleteCustomTemplate = (id: string) => act((s: AppState) => { if (s.guided) s.guided.custom = s.guided.custom.filter((x) => x.id !== id); });
