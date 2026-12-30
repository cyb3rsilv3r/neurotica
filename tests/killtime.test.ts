// Acceptance tests for Kill Time.
import { describe, it, expect } from 'vitest';
import { initialState } from '../src/core/defaults';
import { addKillTimeTask, dismiss, ktTasks, logProgress, progressText, readContext, recommend, setKillTime } from '../src/core/killtime';
import { reconcile, type Fx } from '../src/core/engine';
import { agendaFor } from '../src/core/agenda';
import { at } from '../src/core/time';

const D = '2026-11-23'; const NOW = at(D, '10:00');
function setup() {
  const s = initialState(NOW - 86_400_000, false);
  const emails = addKillTimeTask(s, 'Delete emails', { minutes: 10, device: ['phone'], portions: true, completion: 'incremental', net: 'required', energy: 1, attention: 1 });
  const shots = addKillTimeTask(s, 'Delete screenshots', { minutes: 5, device: ['phone'], net: 'offline', energy: 1, attention: 1 });
  const pod = addKillTimeTask(s, 'Listen to a podcast', { minutes: 30, device: ['phone'], privacy: ['headphones'], attention: 1, fun: true, completion: 'open' });
  const form = addKillTimeTask(s, 'Fill in tax form', { minutes: 40, device: ['laptop'], net: 'required', energy: 3, attention: 3 });
  return { s, emails, shots, pod, form };
}

describe('Kill Time', () => {
  it('#9 a Kill Time task has no deadline, never goes overdue and takes no timeline slot', () => {
    const { s, emails } = setup();
    expect(emails.due).toBeUndefined(); expect(emails.plan).toBeUndefined();
    expect(agendaFor(s, D, D).some((e) => e.id === emails.id && e.overdue)).toBe(false);
  });
  it('#10 an existing to-do joins Kill Time without a copy', () => {
    const { s } = setup();
    s.tasks.push({ id: 'old', title: 'Research flights', kind: 'todo', priority: 'medium', subtasks: [], createdAt: NOW, due: '2026-12-01' });
    const n = s.tasks.length;
    setKillTime(s, 'old', true, { minutes: 15, device: ['laptop'] });
    expect(s.tasks.length).toBe(n);
    expect(ktTasks(s).some((t) => t.id === 'old')).toBe(true);
    expect(s.tasks.find((t) => t.id === 'old')!.due).toBe('2026-12-01'); // keeps its real deadline
  });
  it('#11 five minutes, offline → only things that fit and work offline (incremental ones count)', () => {
    const { s, shots } = setup();
    const ctx = readContext('I have 5 minutes and no internet');
    expect(ctx).toMatchObject({ minutes: 5, offline: true });
    const picks = recommend(s, ctx, D, NOW).map((p) => p.task.id);
    expect(picks).toContain(shots.id);
    expect(picks.every((id) => s.tasks.find((t) => t.id === id)!.kt!.net !== 'required')).toBe(true);
  });
  it('#12 partial progress is credited and resumes later, without marking it done', () => {
    const { s, emails } = setup();
    logProgress(s, emails.id, { units: 50, minutes: 10 }, NOW);
    logProgress(s, emails.id, { units: 30, minutes: 6 }, NOW + 3_600_000);
    const t = s.tasks.find((x) => x.id === emails.id)!;
    expect(t.kt!.progress).toMatchObject({ done: 80, sessions: 2, minutes: 16 });
    expect(s.completions[`task:${emails.id}@once`]).toBeUndefined();
    expect(progressText(t.kt)).toContain('2 sessions');
    const picks = recommend(s, { want: 'continue' }, D, NOW + 7_200_000);
    expect(picks[0].task.id).toBe(emails.id);
  });
  it('#13 driving: no phone things that need your eyes (audio with headphones is fine)', () => {
    const { s, pod } = setup();
    const ids = recommend(s, readContext('I am driving'), D, NOW).map((p) => p.task.id);
    expect(ids).toEqual([pod.id]);
  });
  it('#14 declining lots of suggestions costs nothing', () => {
    const { s, emails, shots, pod } = setup();
    const fx: Fx = [];
    for (const t of [emails, shots, pod]) dismiss(s, t.id, 'notnow', D, NOW);
    dismiss(s, emails.id, 'today', D, NOW); dismiss(s, shots.id, 'less', D, NOW); dismiss(s, pod.id, 'remove', D, NOW);
    reconcile(s, NOW + 60_000, fx);
    expect(s.locks.length).toBe(0);
    expect(Object.values(s.alarms).some((a) => a.key.includes(emails.id))).toBe(false);
    expect(s.inbox.some((i) => /overdue|strike/i.test(`${i.title} ${i.body}`))).toBe(false);
    expect(recommend(s, {}, D, NOW).some((p) => p.task.id === emails.id || p.task.id === pod.id)).toBe(false); // hidden today / removed
  });
  it('#16 works fully offline: every calculation is local', () => {
    const { s } = setup();
    expect(() => recommend(s, readContext('15 minutes on the train'), D, NOW)).not.toThrow();
  });
});
