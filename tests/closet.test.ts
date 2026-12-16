import { describe, it, expect } from 'vitest';
import { initialState } from '../src/core/defaults';
import { logWorn, slotOf, itemName } from '../src/core/closet';
import { removeBackground } from '../src/features/closet/ImageEditor';

describe('closet', () => {
  it('only logging as worn changes wear counts and laundry', () => {
    const s = initialState(Date.now(), false);
    s.closet.push({ id: 'a', createdAt: 1, category: 'tops', sub: 'Crop top', color: '#1f1b1d', colorName: 'Black', laundry: 'clean', wears: 0 });
    s.closet.push({ id: 'b', createdAt: 1, category: 'bottoms', sub: 'Jeans', color: '#4a6a91', colorName: 'Denim', laundry: 'clean', wears: 2, lastWorn: '2026-12-01' });
    s.outfits.push({ id: 'o', name: 'Errands', items: { top: 'a', bottom: 'b' }, createdAt: 1 });
    expect(s.closet.map((i) => i.wears)).toEqual([0, 2]);           // saving didn't count
    logWorn(s, '2026-12-16', ['a', 'b', 'a'], { outfitId: 'o' });
    expect(s.closet.map((i) => [i.wears, i.lastWorn, i.laundry])).toEqual([[1, '2026-12-16', 'worn'], [3, '2026-12-16', 'worn']]);
    expect(s.ootdLog).toHaveLength(1);
    expect(itemName(s.closet[0])).toBe('Black crop top');
    expect(slotOf({ category: 'full' })).toBe('full');
  });
  it('removes a plain background and keeps the garment', () => {
    const w = 20, h = 20, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; const inside = x >= 6 && x < 14 && y >= 6 && y < 14;
      data.set(inside ? [180, 20, 40, 255] : [240 + (x % 3), 238, 236, 255], i); }
    const out = removeBackground({ width: w, height: h, data, colorSpace: 'srgb' } as ImageData, 30);
    expect(out.data[3]).toBe(0);                                   // corner gone
    expect(out.data[(10 * w + 10) * 4 + 3]).toBe(255);             // garment kept
  });
});
