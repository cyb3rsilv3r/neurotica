// Social calendar: share WHEN you're free, nothing else.
//  • This device works out free windows for the next 14 days from your
//    appointments, outside calendars and timed routines, inside the hours
//    you choose, rounded to 30 minutes, at least an hour long.
//  • Only those windows (and the first name you pick) are uploaded.
//  • Each link has its own random code; the server only keeps its hash.
//    Turn a link off any time. Friends don't need the app or an account.
//  • "Ask for this time" requests land in your inbox; accepting one puts
//    it on your calendar.
import { useEffect, useMemo, useState } from 'react';
import { Copy, Link2, Share2 } from 'lucide-react';
import type { AppState } from '../core/types';
import { act, getState, toast, useApp } from '../store/store';
import * as A from '../core/actions';
import { dateKey, fromMin, fmtDate, fmtTime } from '../core/time';
import { freeDays } from './freeTime';
export { freeWindows, freeDays } from './freeTime';
import { pushInbox, type Fx } from '../core/engine';
import { uid } from '../core/ids';
import { auth } from '../foundation/auth';
import { local, useLocal } from '../foundation';
import { Button, Card, Field, Section, cx } from '../ui/kit';

const LS = 'neurotica.social';
type Prefs = { name: string; from: string; to: string; days: number; tokens: Record<string, string> };
const readPrefs = (): Prefs => { try { return { name: '', from: '10:00', to: '21:00', days: 14, tokens: {}, ...JSON.parse(localStorage.getItem(LS) ?? '{}') }; } catch { return { name: '', from: '10:00', to: '21:00', days: 14, tokens: {} }; } };
const savePrefs = (p: Prefs) => { try { localStorage.setItem(LS, JSON.stringify(p)); } catch { /* */ } };
export const PAGE = 'https://neurotica.vercel.app/free.html';

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256(s: string) { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); }

/** Publish the current free windows (only if a link exists and you're signed in). */
export function publishFree() {
  if (!auth.userId()) return;
  const links = local.all('share_links').filter((l) => !l.revoked_at);
  if (!links.length) return;
  const p = readPrefs();
  const windows = freeDays(getState(), dateKey(Date.now()), p);
  const prev = local.get('free_windows', 'me');
  if (prev && JSON.stringify(prev.windows) === JSON.stringify(windows) && (prev.display_name ?? '') === p.name) return;
  local.upsert('free_windows', { id: 'me', display_name: p.name.trim().slice(0, 40) || null, windows });
}

/** New requests → inbox (once each). */
export function syncRequests() {
  const s = getState(); const seenKey = 'neurotica.social.seen';
  let seen: string[] = []; try { seen = JSON.parse(localStorage.getItem(seenKey) ?? '[]'); } catch { /* */ }
  const fresh = local.all('slot_requests').filter((r) => r.status === 'new' && !seen.includes(String(r.id)));
  if (!fresh.length) return;
  act((st: AppState, now: number, fx: Fx) => {
    for (const r of fresh) pushInbox(st, fx, now, { kind: 'info', title: `${r.from_name} asked for ${fmtDate(String(r.day), { weekday: 'short' })} ${fmtTime(fromMin(Number(r.start_min)), s.settings.timeFormat)}`, body: String(r.note ?? 'Open the free-time link page to accept or decline.'), route: { view: 'tracker', cat: 'planning', tracker: 'social' } });
  });
  try { localStorage.setItem(seenKey, JSON.stringify([...seen, ...fresh.map((r) => String(r.id))].slice(-200))); } catch { /* */ }
}

export function SocialTracker() {
  const s = useApp(); const db = useLocal(); const tf = s.settings.timeFormat;
  const [p, setP] = useState(readPrefs); const signedIn = !!auth.userId();
  const set = (x: Partial<Prefs>) => { const n = { ...p, ...x }; setP(n); savePrefs(n); };
  const today = dateKey(Date.now());
  const preview = useMemo(() => freeDays(s, today, p), [s, today, p]);
  const links = db.all('share_links').filter((l) => !l.revoked_at);
  const requests = db.all('slot_requests').filter((r) => r.status === 'new' || r.status === 'seen').sort((a, b) => String(a.day).localeCompare(String(b.day)));
  useEffect(() => { publishFree(); }, [p, s.events, s.routines, links.length]);

  const create = async () => {
    const token = b64url(crypto.getRandomValues(new Uint8Array(24)));
    const id = crypto.randomUUID();
    local.upsert('share_links', { id, token_hash: await sha256(token), label: 'Friends' });
    set({ tokens: { ...p.tokens, [id]: token } });
    setTimeout(publishFree, 50);
    toast('Link made. Share it with people you trust.', 'good');
  };
  const urlFor = (id: string) => (p.tokens[id] ? `${PAGE}#${p.tokens[id]}` : null);
  const copy = async (u: string) => { try { await navigator.clipboard.writeText(u); toast('Copied', 'good'); } catch { toast('Couldn’t copy', 'bad'); } };
  const share = async (u: string) => { try { await navigator.share({ title: 'When I’m free', url: u }); } catch { /* cancelled */ } };
  const revoke = (id: string) => { local.upsert('share_links', { id, revoked_at: new Date().toISOString() }); toast('Link turned off. It stops working right away.', 'good'); };
  const answer = (r: { id: unknown; day: unknown; start_min: unknown; end_min: unknown; from_name: unknown }, ok: boolean) => {
    local.rpc('answer_slot_request', { p_id: r.id, p_status: ok ? 'accepted' : 'declined' }, (st) => st.shadow('slot_requests', { ...(st.get('slot_requests', String(r.id)) ?? {}), id: String(r.id), status: ok ? 'accepted' : 'declined' }));
    if (ok) {
      act(A.upsert, 'events', { id: uid('ev'), title: `Plans with ${r.from_name}`, kind: 'social', schedule: { start: String(r.day), time: fromMin(Number(r.start_min)), endTime: fromMin(Number(r.end_min)), rec: { kind: 'none' } } });
      toast('Added to your calendar. Let them know!', 'good');
    }
  };

  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">When I’m free</span></h2>
      <p className="text-muted text-sm mt-1">Friends open a link and see only your free times. No app or account needed. Nothing else is shared: no titles, places or notes.</p>

      {!signedIn ? (
        <Card className="mt-4"><p className="text-sm">Sign in first (Settings → Account) so the link can work when your phone is off.</p></Card>
      ) : (
        <>
          <Section title="Your links">
            {links.map((l) => { const u = urlFor(String(l.id)); return (
              <Card key={String(l.id)} className="mb-2">
                <div className="flex items-center gap-2 font-bold"><Link2 size={16} /> {String(l.label)}</div>
                {u ? <div className="grid grid-cols-2 gap-2 mt-2">
                  <Button size="sm" onClick={() => copy(u)}><Copy size={15} /> Copy</Button>
                  {'share' in navigator ? <Button size="sm" onClick={() => share(u)}><Share2 size={15} /> Share</Button> : <span />}
                </div> : <p className="text-xs text-muted mt-1">Made on another device. Copy it there, or make a new one here.</p>}
                <button type="button" onClick={() => revoke(String(l.id))} className="text-sm font-bold text-bad mt-2 min-h-9">Turn this link off</button>
              </Card>); })}
            <Button block variant={links.length ? 'ghost' : 'primary'} onClick={create}>{links.length ? '+ Another link' : 'Make my free-time link'}</Button>
            <p className="text-xs text-muted mt-2">Tip: one link per group (friends, family, study group) so you can turn one off without the others.</p>
          </Section>

          {requests.length > 0 && <Section title="Asked for your time">
            {requests.map((r) => (
              <Card key={String(r.id)} className="mb-2">
                <div className="font-bold">{String(r.from_name)} · {fmtDate(String(r.day), { weekday: 'short', month: 'short', day: 'numeric' })} {fmtTime(fromMin(Number(r.start_min)), tf)}–{fmtTime(fromMin(Number(r.end_min)), tf)}</div>
                {r.note ? <p className="text-sm mt-0.5">“{String(r.note)}”</p> : null}
                <div className="grid grid-cols-2 gap-2 mt-2"><Button size="sm" variant="primary" onClick={() => answer(r as never, true)}>Accept</Button><Button size="sm" onClick={() => answer(r as never, false)}>Decline</Button></div>
              </Card>))}
            <p className="text-xs text-muted">They aren’t told automatically. Message them back yourself.</p>
          </Section>}
        </>
      )}

      <Section title="What people can see">
        <Card>
          <Field label="Name on the page"><input value={p.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} placeholder="First name or nickname" /></Field>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <Field label="Free from"><input type="time" step={1800} value={p.from} onChange={(e) => e.target.value && set({ from: e.target.value })} /></Field>
            <Field label="Until"><input type="time" step={1800} value={p.to} onChange={(e) => e.target.value && set({ to: e.target.value })} /></Field>
          </div>
          <div className="mt-3 space-y-1.5">
            {preview.slice(0, 7).map((d) => (
              <div key={d.d} className="flex gap-2 text-sm"><span className="w-12 shrink-0 font-bold text-muted">{fmtDate(d.d, { weekday: 'short' })}</span>
                <span className={cx('flex-1', !d.w.length && 'text-muted')}>{d.w.length ? d.w.map(([a, b]) => `${fmtTime(fromMin(a), tf)}–${fmtTime(fromMin(b), tf)}`).join(', ') : 'Busy'}</span></div>))}
          </div>
          <p className="text-xs text-muted mt-2">Worked out on this phone from appointments, linked calendars and timed routines. To-dos don’t count as busy. Updates whenever you open the app.</p>
        </Card>
      </Section>
    </div>
  );
}
