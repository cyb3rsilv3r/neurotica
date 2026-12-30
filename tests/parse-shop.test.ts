import { it, expect } from 'vitest';
import { parseMessage } from '../src/assistant/parse';
import { initialState } from '../src/core/defaults';
it('shop', () => { const s = initialState(Date.now(), true); const r: any = parseMessage('add milk and eggs to my shopping list', { today: '2026-12-30', state: s, s, now: Date.now() } as any); expect(r[0].k).toBe('shop'); expect(r[0].items).toEqual(['Milk', 'Eggs']); });
