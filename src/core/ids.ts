let n = 0;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (x: string) => UUID_RE.test(x);
export function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = b.map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function uid(prefix = 'id'): string {
  // Tasks, routines, routine steps and habits sync to Postgres (UUID ids).
  if (prefix === 'tk' || prefix === 'rt' || prefix === 'st' || prefix === 'hb') return uuid();
  n = (n + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${n.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
