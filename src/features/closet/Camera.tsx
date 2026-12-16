// Guided camera: live preview with a translucent body outline (or your own
// base photo as a ghost), front/back switch, countdown for hands-free shots,
// retake, and a gallery fallback when the camera isn't available.
import { useEffect, useRef, useState } from 'react';
import { Camera as CamIcon, ImagePlus, RefreshCw, X } from 'lucide-react';
import { Button } from '../../ui/kit';

export const BODY_OUTLINE = 'M50 4c7 0 11 5 11 12s-4 12-11 12-11-5-11-12 4-12 11-12zM36 30h28c8 0 12 5 13 12l6 34c1 4-4 6-6 2l-6-26-1 32 3 54c0 5-7 6-8 1l-6-52h-2l-6 52c-1 5-8 4-8-1l3-54-1-32-6 26c-2 4-7 2-6-2l6-34c1-7 5-12 13-12z';

const TIPS = ['Phone at chest height, about 2–3 steps away.', 'Feet hip-width apart, facing the camera.', 'Arms slightly away from your body.', 'Head, feet and arms inside the outline.'];

export function CameraCapture({ ghost, title, onPhoto, onClose }: { ghost?: string; title: string; onPhoto: (dataUrl: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [err, setErr] = useState<string | null>(null);
  const [count, setCount] = useState(5);
  const [left, setLeft] = useState<number | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [ghostOp, setGhostOp] = useState(0.35);

  useEffect(() => {
    let stream: MediaStream | null = null; let live = true;
    setErr(null);
    if (!navigator.mediaDevices?.getUserMedia) { setErr('This browser can’t open the camera. Use “Upload” instead.'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false })
      .then((s) => { if (!live) { s.getTracks().forEach((t) => t.stop()); return; } stream = s; if (video.current) { video.current.srcObject = s; void video.current.play(); } })
      .catch(() => setErr('Camera blocked or unavailable. Allow camera access in your browser settings, or use “Upload”.'));
    return () => { live = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, [facing, shot]);

  const take = () => {
    const v = video.current; if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    const g = c.getContext('2d')!; if (facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(v, 0, 0); setShot(c.toDataURL('image/jpeg', 0.9));
  };
  const start = () => { if (!count) return take(); setLeft(count); };
  useEffect(() => { if (left == null) return; if (left === 0) { setLeft(null); take(); return; } const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]); // eslint-disable-line

  const upload = (f?: File) => { if (!f) return; const r = new FileReader(); r.onload = () => setShot(String(r.result)); r.readAsDataURL(f); };

  return (
    <div className="fixed inset-0 z-[90] bg-black flex flex-col text-white safe-top safe-bottom" role="dialog" aria-label={title}>
      <div className="flex items-center justify-between px-3 h-14"><button onClick={onClose} aria-label="Close camera" className="h-11 w-11 grid place-items-center"><X /></button><span className="font-bold">{title}</span>
        {!shot ? <button onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')} aria-label="Switch camera" className="h-11 w-11 grid place-items-center"><RefreshCw size={20} /></button> : <span className="w-11" />}</div>
      <div className="relative flex-1 min-h-0 overflow-hidden grid place-items-center">
        {shot ? <img src={shot} alt="Your photo" className="max-h-full max-w-full object-contain" /> : (
          <>
            {!err && <video ref={video} playsInline muted className="h-full w-full object-cover" style={facing === 'user' ? { transform: 'scaleX(-1)' } : undefined} />}
            {err && <p className="p-6 text-center text-white/80">{err}</p>}
            {/* positioning guide: your base photo as a ghost, or a generic outline */}
            <div className="absolute inset-0 pointer-events-none grid place-items-center">
              {ghost ? <img src={ghost} alt="" className="h-[92%] object-contain" style={{ opacity: ghostOp }} />
                : <svg viewBox="0 0 100 200" className="h-[92%]" aria-hidden><path d={BODY_OUTLINE} fill="rgb(255 255 255 / .12)" stroke="rgb(255 255 255 / .85)" strokeWidth="1.2" strokeDasharray="3 2" /></svg>}
              <div className="absolute top-[5%] inset-x-0 border-t border-dashed border-white/40" /><div className="absolute bottom-[4%] inset-x-0 border-t border-dashed border-white/40" />
            </div>
            {left != null && <div className="absolute inset-0 grid place-items-center text-8xl font-bold drop-shadow-lg" aria-live="assertive">{left}</div>}
          </>
        )}
      </div>
      {!shot ? (
        <div className="p-3 space-y-2">
          <p className="text-center text-sm text-white/85">{TIPS[Math.floor(Date.now() / 4000) % TIPS.length]}</p>
          {ghost && <label className="flex items-center gap-2 text-xs"><span>Guide</span><input type="range" min={0} max={0.7} step={0.05} value={ghostOp} onChange={(e) => setGhostOp(Number(e.target.value))} className="flex-1" aria-label="Guide visibility" /></label>}
          <div className="flex items-center justify-between gap-2">
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Timer" className="!bg-white/10 !text-white !border-white/30 w-28"><option value={0}>No timer</option><option value={3}>3 s</option><option value={5}>5 s</option><option value={10}>10 s</option></select>
            <button onClick={start} disabled={!!err || left != null} aria-label="Take photo" className="h-16 w-16 rounded-full border-4 border-white bg-white/20 grid place-items-center disabled:opacity-40"><CamIcon /></button>
            <button onClick={() => file.current?.click()} className="w-28 flex items-center justify-end gap-1 text-sm font-bold"><ImagePlus size={18} /> Upload</button>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
          </div>
        </div>
      ) : (
        <div className="p-3 grid grid-cols-2 gap-2">
          <Button onClick={() => setShot(null)}>Retake</Button>
          <Button variant="primary" onClick={() => onPhoto(shot)}>Use photo</Button>
        </div>
      )}
    </div>
  );
}
