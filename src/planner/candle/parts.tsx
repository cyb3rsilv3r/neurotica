// Candle clock artwork, in swappable pieces. Each piece is a small React
// component (inline SVG) so it scales with the timeline. To use your own
// asset-library art instead, set a URL in CANDLE_ASSETS (an image in public/)
// and that piece is drawn from the image; nothing else changes.
import type { CSSProperties } from 'react';

export const CANDLE_ASSETS: { holder?: string; flame?: string; waxTexture?: string } = {
  // holder: './art/candle/holder.png',
  // flame: './art/candle/flame.png',
  // waxTexture: './art/candle/wax.png',
};

/** Unscheduled wax. */
export const IVORY = '#f3ead8';

/** The flame. Flicker is CSS (`.cdl-flame`), switched off for reduced motion. */
export function Flame({ size = 22, style }: { size?: number; style?: CSSProperties }) {
  if (CANDLE_ASSETS.flame) return <img src={CANDLE_ASSETS.flame} alt="" aria-hidden className="cdl-flame pointer-events-none" style={{ width: size * 0.7, height: size, ...style }} />;
  return (
    <svg aria-hidden viewBox="0 0 20 30" className="cdl-flame pointer-events-none" style={{ width: size * 0.67, height: size, overflow: 'visible', ...style }}>
      <defs>
        <radialGradient id="cdl-glow" cx="50%" cy="60%" r="50%"><stop offset="0" stopColor="#ffd98a" stopOpacity=".55" /><stop offset="1" stopColor="#ffd98a" stopOpacity="0" /></radialGradient>
        <linearGradient id="cdl-fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#ff9a3c" /><stop offset=".55" stopColor="#ffc857" /><stop offset="1" stopColor="#fff3c4" /></linearGradient>
      </defs>
      <circle cx="10" cy="19" r="15" fill="url(#cdl-glow)" />
      <path d="M10 1C13 8 17 12 17 18.5A7 7 0 0 1 3 18.5C3 12 7 8 10 1Z" fill="url(#cdl-fl)" />
      <path d="M10 10C11.5 13.5 13 15.5 13 19A3 3 0 0 1 7 19C7 15.5 8.5 13.5 10 10Z" fill="#fffbea" opacity=".9" />
      <ellipse cx="10" cy="24.5" rx="2.2" ry="1.6" fill="#5aa2ff" opacity=".55" />
    </svg>
  );
}

/** The wick: a short charred thread standing on the melting surface. */
export function Wick({ height = 7 }: { height?: number }) {
  return <span aria-hidden className="block mx-auto rounded-full" style={{ width: 2, height, background: 'linear-gradient(#1b1210, #3a2a24 70%, #6b5348)' }} />;
}

/** Antique silver, Victorian-style holder (a dish on a turned stem and foot). */
export function Holder({ width = 64 }: { width?: number }) {
  if (CANDLE_ASSETS.holder) return <img src={CANDLE_ASSETS.holder} alt="" aria-hidden className="pointer-events-none" style={{ width }} />;
  return (
    <svg aria-hidden viewBox="0 0 64 70" style={{ width, height: width * 70 / 64 }} className="pointer-events-none">
      <defs>
        <linearGradient id="cdl-silver" x1="0" x2="1">
          <stop offset="0" stopColor="#6f7277" /><stop offset=".18" stopColor="#d9dcdf" /><stop offset=".36" stopColor="#9a9da2" />
          <stop offset=".55" stopColor="#f1f2f3" /><stop offset=".75" stopColor="#8b8e93" /><stop offset="1" stopColor="#5e6166" />
        </linearGradient>
        <linearGradient id="cdl-silver-v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity=".5" /><stop offset="1" stopColor="#000" stopOpacity=".18" /></linearGradient>
      </defs>
      <g stroke="#3f4246" strokeWidth="1.2">
        {/* socket */}
        <path d="M24 2h16l-1.5 9h-13Z" fill="url(#cdl-silver)" />
        <path d="M22 11h20c0 2-2 3.5-4 3.5H26c-2 0-4-1.5-4-3.5Z" fill="url(#cdl-silver)" />
        {/* drip dish with scalloped rim */}
        <path d="M6 16c4-2 8 1 13-0.5s9 1.5 13 0 9 1.5 13 .5 9-1 13 0c0 5-9 8-26 8S6 21 6 16Z" fill="url(#cdl-silver)" />
        <ellipse cx="32" cy="16.3" rx="24" ry="2.8" fill="url(#cdl-silver-v)" stroke="none" />
        {/* turned stem with knops */}
        <path d="M29 24h6l-.5 5c2 1 2 4 0 5l1 8h-7l1-8c-2-1-2-4 0-5Z" fill="url(#cdl-silver)" />
        <ellipse cx="32" cy="31.5" rx="5.5" ry="2.6" fill="url(#cdl-silver)" />
        <path d="M27 42h10c1 3 3 5 3 8H24c0-3 2-5 3-8Z" fill="url(#cdl-silver)" />
        {/* stepped foot */}
        <path d="M14 56c0-4 8-6 18-6s18 2 18 6Z" fill="url(#cdl-silver)" />
        <path d="M8 62c0-4 10-6 24-6s24 2 24 6v2c0 2-10 4-24 4S8 66 8 64Z" fill="url(#cdl-silver)" />
        <path d="M12 60.5c6 1.6 14 2.2 20 2.2s14-.6 20-2.2" fill="none" stroke="#f6f7f8" strokeWidth=".9" opacity=".7" />
        {/* engraved beading */}
        {[16, 22, 28, 36, 42, 48].map((x) => <circle key={x} cx={x} cy="64.6" r=".9" fill="#4d5055" stroke="none" />)}
      </g>
    </svg>
  );
}

/** Wax surface style: the colour plus a soft rounded shine. */
export function waxStyle(color: string): CSSProperties {
  return {
    backgroundColor: color,
    backgroundImage: CANDLE_ASSETS.waxTexture
      ? `linear-gradient(90deg, rgba(0,0,0,.14), rgba(255,255,255,.28) 35%, rgba(255,255,255,.05) 55%, rgba(0,0,0,.16)), url(${CANDLE_ASSETS.waxTexture})`
      : 'linear-gradient(90deg, rgba(0,0,0,.14), rgba(255,255,255,.32) 32%, rgba(255,255,255,.06) 55%, rgba(0,0,0,.18))',
  };
}
