// Garment photo editor, all on the device, no AI:
//  • Remove background: flood-fills from the edges, taking out anything close
//    to the border colours (works for clothes shot on a plain background).
//  • Eraser / restore brush for touch-ups.
//  • Crop: auto-trim to the garment, or adjust each edge by hand.
// Saves a transparent PNG.
import { useEffect, useRef, useState } from 'react';
import { Eraser, Paintbrush, Scissors, Undo2, Wand2 } from 'lucide-react';
import { Button, cx } from '../../ui/kit';

type Tool = 'erase' | 'restore' | null;
const MAX = 900;

export function removeBackground(img: ImageData, tolerance: number) {
  const { width: w, height: h, data } = img;
  // Reference colours: average of each border, so gradients/shadows on one side still work.
  const ref: number[][] = [];
  const sample = (x: number, y: number) => { const i = (y * w + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  for (let k = 0; k < 24; k++) { const t = k / 23; ref.push(sample(Math.round(t * (w - 1)), 0), sample(Math.round(t * (w - 1)), h - 1), sample(0, Math.round(t * (h - 1))), sample(w - 1, Math.round(t * (h - 1)))); }
  const tol2 = tolerance * tolerance;
  const near = (i: number) => { const r = data[i], g = data[i + 1], b = data[i + 2]; for (const [R, G, B] of ref) { const d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (d < tol2) return true; } return false; };
  const seen = new Uint8Array(w * h); const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const p = stack.pop()!; if (seen[p]) continue; seen[p] = 1;
    const i = p * 4; if (data[i + 3] === 0 || !near(i)) continue;
    data[i + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (y > 0) stack.push(p - w); if (y < h - 1) stack.push(p + w);
  }
  // Soften the cut edge a little.
  for (let p = 0; p < w * h; p++) { const i = p * 4; if (data[i + 3] === 0) continue; const x = p % w, y = (p / w) | 0; let bg = 0;
    for (const q of [p - 1, p + 1, p - w, p + w]) if (q >= 0 && q < w * h && Math.abs((q % w) - x) <= 1 && Math.abs(((q / w) | 0) - y) <= 1 && data[q * 4 + 3] === 0) bg++;
    if (bg >= 2) data[i + 3] = 150; }
  return img;
}

/** Bounding box of visible pixels. */
function contentBox(img: ImageData) {
  const { width: w, height: h, data } = img; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

export function ImageEditor({ src, initialCrop, onSave, onCancel, title = 'Edit photo' }: { src: string; initialCrop?: { t: number; b: number; l: number; r: number }; onSave: (png: string, crop: { t: number; b: number; l: number; r: number }) => void; onCancel: () => void; title?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const original = useRef<ImageData | null>(null);
  const history = useRef<ImageData[]>([]);
  const [tol, setTol] = useState(38);
  const [tool, setTool] = useState<Tool>(null);
  const [brush, setBrush] = useState(26);
  const [crop, setCrop] = useState(initialCrop ?? { t: 0, b: 0, l: 0, r: 0 }); // % trimmed from each edge
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, MAX / Math.max(img.width, img.height));
      const c = canvas.current!; c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, c.width, c.height);
      original.current = g.getImageData(0, 0, c.width, c.height); setReady(true);
    };
    img.src = src;
  }, [src]);

  const ctx = () => canvas.current!.getContext('2d', { willReadFrequently: true })!;
  const snapshot = () => { const c = canvas.current!; history.current.push(ctx().getImageData(0, 0, c.width, c.height)); if (history.current.length > 15) history.current.shift(); };
  const undo = () => { const d = history.current.pop(); if (d) ctx().putImageData(d, 0, 0); };
  const autoBg = () => { const c = canvas.current!; snapshot(); const d = ctx().getImageData(0, 0, c.width, c.height); ctx().putImageData(removeBackground(d, tol), 0, 0); };
  const trim = () => { const c = canvas.current!; const b = contentBox(ctx().getImageData(0, 0, c.width, c.height)); if (!b) return; const pad = 0.01;
    setCrop({ l: Math.max(0, b.x0 / c.width * 100 - pad * 100), r: Math.max(0, (c.width - b.x1) / c.width * 100 - pad * 100), t: Math.max(0, b.y0 / c.height * 100 - pad * 100), b: Math.max(0, (c.height - b.y1) / c.height * 100 - pad * 100) }); };

  // Brush painting (erase to transparent / restore from the original).
  const painting = useRef(false);
  const paint = (e: React.PointerEvent) => {
    if (!tool || !painting.current) return;
    const c = canvas.current!; const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) * (c.width / r.width), y = (e.clientY - r.top) * (c.height / r.height);
    const rad = brush * (c.width / r.width) / 2; const g = ctx();
    if (tool === 'erase') { g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill(); g.restore(); }
    else if (original.current) {
      const x0 = Math.max(0, Math.floor(x - rad)), y0 = Math.max(0, Math.floor(y - rad)); const s = Math.ceil(rad * 2);
      const cur = g.getImageData(x0, y0, Math.min(s, c.width - x0), Math.min(s, c.height - y0)); const o = original.current;
      for (let yy = 0; yy < cur.height; yy++) for (let xx = 0; xx < cur.width; xx++) { if ((xx + x0 - x) ** 2 + (yy + y0 - y) ** 2 > rad * rad) continue;
        const i = (yy * cur.width + xx) * 4, j = ((yy + y0) * o.width + xx + x0) * 4; cur.data[i] = o.data[j]; cur.data[i + 1] = o.data[j + 1]; cur.data[i + 2] = o.data[j + 2]; cur.data[i + 3] = o.data[j + 3]; }
      g.putImageData(cur, x0, y0);
    }
  };

  const save = () => {
    const c = canvas.current!; const sx = Math.round(c.width * crop.l / 100), sy = Math.round(c.height * crop.t / 100);
    const sw = Math.max(1, Math.round(c.width * (1 - (crop.l + crop.r) / 100))), sh = Math.max(1, Math.round(c.height * (1 - (crop.t + crop.b) / 100)));
    const out = document.createElement('canvas'); out.width = sw; out.height = sh;
    out.getContext('2d')!.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
    onSave(out.toDataURL('image/png'), crop);
  };

  const edge = (k: keyof typeof crop, label: string) => (
    <label className="flex items-center gap-2 text-xs font-bold text-muted"><span className="w-12">{label}</span>
      <input type="range" min={0} max={45} value={crop[k]} onChange={(e) => setCrop({ ...crop, [k]: Number(e.target.value) })} className="flex-1" aria-label={`Trim ${label}`} /></label>
  );
  return (
    <div className="fixed inset-0 z-[90] bg-bg flex flex-col safe-top safe-bottom" role="dialog" aria-label={title}>
      <div className="flex items-center justify-between px-4 h-14 border-b-2 border-line"><button onClick={onCancel} className="font-bold text-muted min-h-10">Cancel</button><h2 className="text-xl">{title}</h2><Button size="sm" variant="primary" onClick={save} disabled={!ready}>Save</Button></div>
      <div className="flex-1 min-h-0 grid place-items-center p-3 overflow-hidden" style={{ background: 'repeating-conic-gradient(rgb(var(--surface-2)) 0 25%, rgb(var(--surface)) 0 50%) 0 0 / 20px 20px' }}>
        <div className="relative max-h-full max-w-full">
          <canvas ref={canvas} className={cx('max-h-[52vh] max-w-full touch-none', tool && 'cursor-crosshair')}
            onPointerDown={(e) => { if (!tool) return; snapshot(); painting.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); paint(e); }}
            onPointerMove={paint} onPointerUp={() => { painting.current = false; }} />
          <div className="absolute pointer-events-none border-2 border-dashed border-accent" style={{ left: `${crop.l}%`, right: `${crop.r}%`, top: `${crop.t}%`, bottom: `${crop.b}%`, boxShadow: '0 0 0 9999px rgb(0 0 0 / .45)' }} />
        </div>
      </div>
      <div className="p-3 space-y-3 border-t-2 border-line max-h-[40vh] overflow-y-auto">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={autoBg}><Wand2 size={15} /> Remove background</Button>
          <Button size="sm" onClick={trim}><Scissors size={15} /> Auto-crop</Button>
          <Button size="sm" aria-pressed={tool === 'erase'} onClick={() => setTool(tool === 'erase' ? null : 'erase')} variant={tool === 'erase' ? 'primary' : 'secondary'}><Eraser size={15} /> Erase</Button>
          <Button size="sm" aria-pressed={tool === 'restore'} onClick={() => setTool(tool === 'restore' ? null : 'restore')} variant={tool === 'restore' ? 'primary' : 'secondary'}><Paintbrush size={15} /> Restore</Button>
          <Button size="sm" onClick={undo} aria-label="Undo"><Undo2 size={15} /></Button>
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-muted"><span className="w-28">Background match</span><input type="range" min={10} max={90} value={tol} onChange={(e) => setTol(Number(e.target.value))} className="flex-1" aria-label="Background match tolerance" /></label>
        {tool && <label className="flex items-center gap-2 text-xs font-bold text-muted"><span className="w-28">Brush size</span><input type="range" min={6} max={80} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="flex-1" aria-label="Brush size" /></label>}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">{edge('t', 'Top')}{edge('b', 'Bottom')}{edge('l', 'Left')}{edge('r', 'Right')}</div>
        <p className="text-[11px] text-muted">Background removal works best on a plain wall, bed sheet or floor. It all happens on your phone; nothing is uploaded.</p>
      </div>
    </div>
  );
}
