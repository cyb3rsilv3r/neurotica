// Photos are stored separately from the main state (one key per photo)
// so the state stays small. Images are downscaled to ~1000px JPEG.
import { useEffect, useState } from 'react';
import { services } from './index';
import { uid } from '../core/ids';

const cache = new Map<string, string>();

export async function savePhoto(file: File, max = 1000): Promise<string> {
  const url = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read image')); i.src = url; });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const data = c.toDataURL('image/jpeg', 0.78);
  const id = uid('photo');
  await services.storage.save(`photo:${id}`, data);
  cache.set(id, data);
  return id;
}
/** Save an already-processed image (e.g. a transparent PNG from the closet editor). */
export async function savePhotoData(data: string): Promise<string> {
  const id = uid('photo');
  await services.storage.save(`photo:${id}`, data);
  cache.set(id, data);
  return id;
}
export async function deletePhoto(id?: string) { if (!id) return; cache.delete(id); await services.storage.remove(`photo:${id}`); }
export async function loadPhoto(id: string) {
  if (cache.has(id)) return cache.get(id)!;
  const d = await services.storage.load<string>(`photo:${id}`);
  if (d) cache.set(id, d);
  return d;
}
export function usePhoto(id?: string) {
  const [src, setSrc] = useState<string | null>(id ? cache.get(id) ?? null : null);
  useEffect(() => { let on = true; if (id) void loadPhoto(id).then((d) => on && setSrc(d)); else setSrc(null); return () => { on = false; }; }, [id]);
  return src;
}
