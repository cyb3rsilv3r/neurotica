import { describe, expect, it } from 'vitest';
import { applyEntry, entriesOf } from '../src/foundation/lifeBridge';
import { initialState } from '../src/core/defaults';

describe('life records mapping', () => {
  it('round-trips items, dated maps and non-planner completions, and skips demo items', () => {
    const a = initialState(Date.now(), false);
    a.events.push({ id: 'ev1', title: 'Dentist', date: '2026-12-20' } as never);
    a.events.push({ id: 'ev2', title: 'Demo', date: '2026-12-20', sample: true } as never);
    a.water['2026-12-16'] = 3;
    a.completions['med:m1@2026-12-16'] = { at: 1 };
    a.completions['task:11111111-1111-4111-8111-111111111111@once'] = { at: 1 };
    const es = entriesOf(a);
    expect(es.find((e) => e.key === 'ev1')).toBeTruthy();
    expect(es.find((e) => e.key === 'ev2')).toBeFalsy();
    expect(es.some((e) => e.col === 'done' && e.key.startsWith('task:'))).toBe(false);
    const b = initialState(Date.now(), false);
    for (const e of es) applyEntry(b, e.col, e.key, structuredClone(e.data), false);
    expect(b.events.map((x) => x.id)).toEqual(['ev1']);
    expect(b.water['2026-12-16']).toBe(3);
    expect(b.completions['med:m1@2026-12-16']).toEqual({ at: 1 });
    applyEntry(b, 'events', 'ev1', null, true);
    expect(b.events).toEqual([]);
  });
});
