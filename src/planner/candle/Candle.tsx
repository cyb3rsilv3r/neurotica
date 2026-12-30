// The candle clock: one taper running down the day. Scheduled time is
// coloured wax, free time is ivory. It burns from the top by the real clock
// (worked out from the time each render, not a running animation), so it's
// right whenever the app opens. Past days are burned out, future days unlit.
// Task completion doesn't change the wax: time passing and getting things
// done are separate.
import { memo } from 'react';
import { Flame, Holder, IVORY, Wick, waxStyle } from './parts';

export interface WaxBlock { key: string; start: number; end: number; color: string; lane: number; lanes: number }
const DAY = 24 * 60;

/** Minutes of wax already burned: by the clock alone, never by what's been ticked off. */
export function burnedMinutes(state: 'past' | 'today' | 'future', nowMin: number) {
  return state === 'past' ? DAY : state === 'today' ? Math.min(DAY, Math.max(0, nowMin)) : 0;
}
/** The exposed top matches the layer being burned through (ivory only in free time). */
export function surfaceColor(blocks: WaxBlock[], burned: number) {
  return blocks.filter((b) => b.start <= burned && b.end > burned).sort((a, b) => a.lane - b.lane)[0]?.color ?? IVORY;
}

export const Candle = memo(function Candle({ blocks, ppm, x, width, state, nowMin }: {
  blocks: WaxBlock[]; ppm: number; x: number; width: number;
  state: 'past' | 'today' | 'future'; nowMin: number;
}) {
  const burned = burnedMinutes(state, nowMin);
  const top = burned * ppm;
  const left = x - width / 2;
  const surface = surfaceColor(blocks, burned);
  const lit = state === 'today';
  return (
    <div aria-hidden className="absolute inset-y-0 pointer-events-none" style={{ left: 0, right: 0 }}>
      {burned < DAY && (
        <>
          {/* ivory body */}
          <div className="absolute cdl-wax" style={{ top, height: DAY * ppm - top, left, width, ...waxStyle(IVORY), borderLeft: '1px solid rgba(70,45,30,.18)', borderRight: '1px solid rgba(70,45,30,.25)' }} />
          {/* coloured layers, clipped to what hasn't burned yet */}
          {blocks.map((b) => {
            const s = Math.max(b.start, burned); if (b.end <= s) return null;
            const w = width / b.lanes;
            return <div key={b.key} className="absolute cdl-wax cdl-layer" style={{ top: s * ppm, height: (b.end - s) * ppm, left: left + b.lane * w, width: w, ...waxStyle(b.color) }} />;
          })}
          {/* engraved hour marks on the wax that's left */}
          {Array.from({ length: 23 }, (_, i) => (i + 1) * 60).filter((m) => m > burned + 4).map((m) => (
            <div key={m} className="absolute" style={{ top: m * ppm, left: left + width * 0.22, width: width * 0.56, height: 1, background: 'rgba(60,35,25,.28)' }} />
          ))}
          {/* the melting surface: same colour as the layer being burned, a soft pool and a couple of drips */}
          <div className="absolute rounded-[50%]" style={{ top: top - 2.5, height: 5, left: left - 0.5, width: width + 1, background: surface, boxShadow: 'inset 0 1.5px 2px rgba(0,0,0,.22)' }} />
          {lit && <>
            <div className="absolute rounded-b-full cdl-drip" style={{ top: top + 1, left: left - 1, width: 3, height: 9, background: surface, filter: 'brightness(.97)' }} />
            <div className="absolute rounded-b-full cdl-drip" style={{ top: top + 1, left: left + width - 2.5, width: 3, height: 5, background: surface, animationDelay: '-2.5s', filter: 'brightness(.95)' }} />
          </>}
          {/* wick and flame sit on the surface */}
          <div className="absolute" style={{ top: top - 7 - (lit ? 20 : 0), left: x - 8, width: 16, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            {lit && <Flame size={20} style={{ marginBottom: -3 }} />}
            <Wick height={7} />
          </div>
        </>
      )}
    </div>
  );
});

/** The holder, drawn below midnight at the foot of the day. */
export function CandleFoot({ x, width, burnedOut }: { x: number; width: number; burnedOut: boolean }) {
  const w = Math.max(44, width * 3.6);
  return (
    <div aria-hidden className="relative pointer-events-none" style={{ height: w * 70 / 64 + 64 }}>
      {burnedOut && <div className="absolute rounded-[50%]" style={{ top: 1, left: x - width * 0.9, width: width * 1.8, height: 5, background: '#efe3cc', boxShadow: 'inset 0 1px 2px rgba(0,0,0,.25)' }} />}
      <div className="absolute" style={{ top: -5, left: x - w / 2 }}><Holder width={w} /></div>
    </div>
  );
}
