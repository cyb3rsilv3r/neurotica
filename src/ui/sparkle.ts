// Tiny silver sparkles: a short burst wherever you tap something clickable,
// and a slow twinkle on whatever is currently selected (CSS, see index.css).
// Off when the person prefers reduced motion.
const CLICKABLE = 'button, a[href], [role="button"], [role="checkbox"], [role="tab"], [role="switch"], summary, label[for], select';
const STAR = '<svg viewBox="0 0 10 10" width="100%" height="100%"><path d="M5 0C5.4 3.6 6.4 4.6 10 5 6.4 5.4 5.4 6.4 5 10 4.6 6.4 3.6 5.4 0 5 3.6 4.6 4.6 3.6 5 0Z" fill="currentColor"/></svg>';

const reduced = () => document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function installSparkles() {
  let layer: HTMLDivElement | null = null;
  const ensure = () => {
    if (layer?.isConnected) return layer;
    layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.className = 'spark-layer';
    document.body.appendChild(layer);
    return layer;
  };
  document.addEventListener('pointerdown', (e) => {
    if (reduced() || e.button > 0) return;
    const el = (e.target as Element | null)?.closest?.(CLICKABLE) as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled || el.closest('[data-nospark]')) return;
    const host = ensure();
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
      const d = 16 + Math.random() * 16;
      const s = document.createElement('span');
      s.className = 'tap-spark';
      s.innerHTML = STAR;
      s.style.left = `${e.clientX}px`; s.style.top = `${e.clientY}px`;
      s.style.setProperty('--dx', `${Math.cos(a) * d}px`); s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
      s.style.setProperty('--sz', `${5 + Math.random() * 4}px`);
      s.style.animationDelay = `${Math.random() * 60}ms`;
      host.appendChild(s);
      setTimeout(() => s.remove(), 800);
    }
  }, { capture: true, passive: true });
}
