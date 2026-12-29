import { describe, expect, it } from 'vitest';
import { parseMessage } from '../src/assistant/parse';

const P = (m: string) => parseMessage(m, { today: '2026-12-29' }).map((i) => [i.k, (i as { title?: string }).title ?? '']);

describe('brain dumps (voice typing)', () => {
  it('glues fragments, drops chit-chat, splits lists and carries "it"', () => {
    expect(P("Okay, so I'm not ready for my morning. Check. In yet but I have a bunch of things that I need to do. Take my hair out and then wash it. And then moisturise and braid it. Take out the trash and the recycling. As well as applying to this job and finishing my nails")).toEqual([
      ['chat', ''], ['chat', ''],
      ['task', 'Take my hair out'], ['task', 'Wash my hair'], ['task', 'Moisturise and braid my hair'],
      ['task', 'Take out the trash and the recycling'], ['task', 'Apply to this job'], ['task', 'Finish my nails'],
    ]);
  });
  it('treats feelings as talk', () => {
    expect(P('ugh today was a lot')).toEqual([['chat', '']]);
    expect(P("I'm so tired")).toEqual([['chat', '']]);
  });
});
