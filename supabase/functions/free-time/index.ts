// Social calendar: the public side of a "when am I free" link.
//   GET  ?t=<token>  → { name, updatedAt, days: [{ d, w: [[startMin, endMin], …] }] }
//   POST { t, d, s, e, name, note } → ask for a time (lands in the owner's inbox)
// Only coarse free windows are ever published (the device computes them);
// no titles, places or notes. Tokens are random; only their hash is stored.
// Revoked or unknown links return 404 and look the same.
import { adminClient, handle } from '../_shared/auth.ts';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, apikey, authorization, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

async function sha256(s: string) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
type Day = { d: string; w: [number, number][] };
const today = () => new Date(Date.now() - 14 * 3600_000).toISOString().slice(0, 10); // lenient for time zones

Deno.serve(handle(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const db = adminClient();
  const url = new URL(req.url);
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) as Record<string, unknown> : {};
  const token = String((req.method === 'POST' ? body.t : url.searchParams.get('t')) ?? '');
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return json({ error: 'not_found' }, 404);
  const { data: link } = await db.from('share_links').select('id, user_id').eq('token_hash', await sha256(token)).is('revoked_at', null).is('deleted_at', null).maybeSingle();
  if (!link) return json({ error: 'not_found' }, 404);
  const { data: fw } = await db.from('free_windows').select('display_name, windows, updated_at').eq('user_id', link.user_id).maybeSingle();
  const from = today();
  const days = ((fw?.windows ?? []) as Day[]).filter((x) => typeof x?.d === 'string' && x.d >= from).slice(0, 21);

  if (req.method === 'GET') return json({ name: fw?.display_name ?? null, updatedAt: fw?.updated_at ?? null, days });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const d = String(body.d ?? ''); const s = Number(body.s); const e = Number(body.e);
  const name = String(body.name ?? '').trim().slice(0, 40); const note = String(body.note ?? '').trim().slice(0, 280);
  if (!name) return json({ error: 'name' }, 400);
  const fits = days.some((x) => x.d === d && x.w.some(([a, b]) => s >= a && e <= b && e > s));
  if (!Number.isInteger(s) || !Number.isInteger(e) || !fits) return json({ error: 'not_free' }, 409);
  // Light rate limit per link: 6 requests an hour.
  const { count } = await db.from('slot_requests').select('id', { count: 'exact', head: true }).eq('link_id', link.id).gt('created_at', new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= 6) return json({ error: 'slow_down' }, 429);
  const { error } = await db.from('slot_requests').insert({ user_id: link.user_id, link_id: link.id, day: d, start_min: s, end_min: e, from_name: name, note: note || null });
  if (error) return json({ error: 'failed' }, 500);
  return json({ ok: true });
}));
