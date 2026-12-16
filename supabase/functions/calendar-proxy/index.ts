// Fetches a calendar address (Google "secret address in iCal format", an
// iCloud public calendar link, Outlook…) for a signed-in user, because those
// servers don't let browsers read them directly. Only public https hosts,
// only iCalendar data, at most 5 MB. Nothing is stored.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle } from '../_shared/auth.ts';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json' } });
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[|::|fc|fd|.*\.local$|.*\.internal$)/i;

Deno.serve(handle(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('authorization') ?? '' } } });
  const { data } = await user.auth.getUser();
  if (!data.user) return json({ error: 'Sign in to add outside calendars.' }, 401);

  const { url: raw } = await req.json().catch(() => ({ url: '' }));
  let u: URL;
  try { u = new URL(String(raw).trim().replace(/^webcals?:\/\//i, 'https://')); } catch { return json({ error: 'That doesn’t look like a calendar address.' }, 400); }
  if (u.protocol !== 'https:' || PRIVATE.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return json({ error: 'Use a public https calendar address.' }, 400);

  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    // Follow redirects by hand so every hop gets the same public-host check.
    let r: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      r = await fetch(u, { signal: ctl.signal, redirect: 'manual', headers: { accept: 'text/calendar, */*' } });
      const loc = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
      if (!loc) break;
      u = new URL(loc, u);
      if (u.protocol !== 'https:' || PRIVATE.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return json({ error: 'That calendar redirects somewhere unsafe.' }, 400);
    }
    if (!r) return json({ error: 'Couldn’t reach that calendar.' }, 504);
    if (!r.ok) return json({ error: `The calendar server said ${r.status}. Check the address is the secret/public iCal link.` }, 502);
    const reader = r.body!.getReader(); const chunks: Uint8Array[] = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > 5_000_000) return json({ error: 'That calendar is too big (over 5 MB).' }, 413); chunks.push(value); }
    const text = new TextDecoder().decode(chunks.length === 1 ? chunks[0] : new Uint8Array(chunks.flatMap((c) => [...c])));
    if (!text.includes('BEGIN:VCALENDAR')) return json({ error: 'That address isn’t an iCal calendar. In Google, use “Secret address in iCal format”.' }, 422);
    return new Response(text, { headers: { ...cors, 'content-type': 'text/calendar; charset=utf-8' } });
  } catch { return json({ error: 'Couldn’t reach that calendar. Try again in a moment.' }, 504); }
  finally { clearTimeout(timer); }
}));
