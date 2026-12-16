// Calendar links, both directions.
//  • Out: a private .ics address you subscribe to in Google or iPhone Calendar.
//  • In: Google/iCloud/Outlook calendar addresses, shown on your timeline as
//    fixed blocks. Fetched through our server (calendar-proxy) and cached on
//    this device; refreshed when you open the app, at most every 30 minutes.
import { useState, useSyncExternalStore } from 'react';
import { CalendarPlus, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { parseIcs, eventsOn, type DayEvent, type IcsEvent } from '../core/ics';
import { supabase } from '../foundation/supabase';
import { auth } from '../foundation/auth';
import { uid } from '../core/ids';
import { toast } from '../store/store';
import { Button, Card, Field, Section, cx } from '../ui/kit';

export interface OutsideCalendar { id: string; name: string; url: string; color: string; fetchedAt?: number; error?: string; count?: number }

const LS = 'neurotica.calendars';
const COLORS = ['#6c8ebf', '#7fae6b', '#e9a23b', '#9d8bd1', '#d98aa6', '#5aa2c2'];
let cals: OutsideCalendar[] = (() => { try { return JSON.parse(localStorage.getItem(LS) ?? '[]'); } catch { return []; } })();
const parsed = new Map<string, IcsEvent[]>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };
const save = () => { try { localStorage.setItem(LS, JSON.stringify(cals)); } catch { /* full */ } emit(); };

function loadCache(c: OutsideCalendar) {
  if (parsed.has(c.id)) return parsed.get(c.id)!;
  try { const t = localStorage.getItem(`${LS}.${c.id}`); const ev = t ? parseIcs(t) : []; parsed.set(c.id, ev); return ev; } catch { return []; }
}

export function subscribeCalendars(l: () => void) { listeners.add(l); return () => listeners.delete(l); }
export const useCalendarsVersion = () => useSyncExternalStore(subscribeCalendars, () => version);
export const outsideCalendars = () => cals;

/** Every outside event on a day, tagged with its calendar. */
export function outsideEventsOn(date: string): (DayEvent & { cal: OutsideCalendar })[] {
  return cals.flatMap((c) => eventsOn(loadCache(c), date).map((e) => ({ ...e, cal: c })));
}

async function fetchCal(c: OutsideCalendar) {
  if (!supabase) throw new Error('Sync isn’t set up on this copy of Neurotica.');
  const { data, error } = await supabase.functions.invoke('calendar-proxy', { body: { url: c.url } });
  if (error) {
    let msg = 'Couldn’t load that calendar.';
    try { const b = await (error as { context?: Response }).context?.json(); if (b?.error) msg = b.error; } catch { /* */ }
    throw new Error(msg);
  }
  const text = typeof data === 'string' ? data : await new Response(data as BodyInit).text();
  const ev = parseIcs(text);
  try { localStorage.setItem(`${LS}.${c.id}`, text); } catch { /* too big to cache: keep in memory */ }
  parsed.set(c.id, ev);
  return ev.length;
}

export async function refreshCalendars(force = false) {
  if (!auth.userId()) return;
  for (const c of cals) {
    if (!force && c.fetchedAt && Date.now() - c.fetchedAt < 30 * 60000) continue;
    try { c.count = await fetchCal(c); c.error = undefined; c.fetchedAt = Date.now(); }
    catch (e) { c.error = (e as Error).message; }
  }
  save();
}

// ── Settings page ───────────────────────────────────────────
export function CalendarsTracker() {
  useCalendarsVersion();
  const signedIn = !!auth.userId();
  const [feed, setFeed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');

  const getFeed = async () => {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('calendar-feed', { body: {} });
    setBusy(false);
    if (error || !data?.url) { toast('Couldn’t make your link. Check you’re signed in.', 'bad'); return; }
    setFeed(data.url);
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast('Copied', 'good'); } catch { toast('Press and hold the link to copy it', 'info'); } };
  const add = async () => {
    const c: OutsideCalendar = { id: uid('cal'), name: name.trim() || 'My calendar', url: url.trim(), color: COLORS[cals.length % COLORS.length] };
    setBusy(true);
    try { c.count = await fetchCal(c); c.fetchedAt = Date.now(); cals = [...cals, c]; save(); setName(''); setUrl(''); toast(`Added ${c.name}: ${c.count} event${c.count === 1 ? '' : 's'}`, 'good'); }
    catch (e) { toast((e as Error).message, 'bad'); }
    setBusy(false);
  };
  const remove = (id: string) => { cals = cals.filter((c) => c.id !== id); parsed.delete(id); try { localStorage.removeItem(`${LS}.${id}`); } catch { /* */ } save(); };

  if (!signedIn) return <Card><p className="font-bold">Sign in first</p><p className="text-sm text-muted mt-1">Calendar links run through your account so they stay private. Sign in under Account &amp; sync, then come back.</p></Card>;

  return (
    <div>
      <Section title="Neurotica in your calendar">
        <Card>
          <p className="text-sm">Your planned tasks, deadlines, routines and habits show up in Google Calendar or your iPhone calendar. It’s read-only there: make changes in Neurotica.</p>
          {feed ? (
            <>
              <div className="mt-3 flex gap-2"><input readOnly value={feed} aria-label="Your calendar link" className="flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} /><Button onClick={() => copy(feed)}><Copy size={15} /> Copy</Button></div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <a className="rounded-2xl border-2 border-line p-3 text-sm font-bold" href={feed.replace(/^https:/, 'webcal:')}>📱 Add to iPhone / Mac Calendar</a>
                <a className="rounded-2xl border-2 border-line p-3 text-sm font-bold" target="_blank" rel="noreferrer" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed.replace(/^https:/, 'webcal:'))}`}>🗓️ Add to Google Calendar</a>
              </div>
              <p className="text-xs text-muted mt-2">Google checks for changes every few hours; iPhone lets you pick how often (Settings → Calendar → Accounts → Subscribed calendars). Keep this link private: anyone with it can see your plans.</p>
            </>
          ) : <Button variant="primary" className="mt-3" onClick={getFeed} disabled={busy}><CalendarPlus size={16} /> Get my calendar link</Button>}
        </Card>
      </Section>

      <Section title="Your calendars in Neurotica">
        <p className="text-sm text-muted mb-2">Events show on your timeline as fixed blocks, so you can plan around them.</p>
        {cals.map((c) => (
          <Card key={c.id} className="!p-3 mb-2">
            <div className="flex items-center gap-3">
              <span className="h-4 w-4 rounded-full shrink-0" style={{ background: c.color }} />
              <div className="flex-1 min-w-0"><div className="font-bold truncate">{c.name}</div>
                <div className={cx('text-xs', c.error ? 'text-bad' : 'text-muted')}>{c.error ?? `${c.count ?? 0} events · updated ${c.fetchedAt ? new Date(c.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'never'}`}</div></div>
              <button type="button" aria-label={`Remove ${c.name}`} onClick={() => remove(c.id)} className="h-9 w-9 grid place-items-center rounded-full text-muted"><Trash2 size={16} /></button>
            </div>
          </Card>
        ))}
        {cals.length > 0 && <Button size="sm" onClick={() => { void refreshCalendars(true); toast('Refreshing…', 'info'); }}><RefreshCw size={14} /> Refresh now</Button>}
        <Card className="mt-3">
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Work, Uni, Family…" /></Field>
          <Field label="Calendar address"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" inputMode="url" /></Field>
          <Button variant="primary" onClick={add} disabled={busy || !/^(https|webcals?):\/\//i.test(url.trim())}>Add calendar</Button>
          <details className="mt-3 text-sm">
            <summary className="font-bold cursor-pointer">Where do I find the address?</summary>
            <p className="mt-2"><b>Google:</b> on a computer, open Google Calendar → ⚙️ Settings → click the calendar on the left → scroll to “Integrate calendar” → copy <i>Secret address in iCal format</i>.</p>
            <p className="mt-2"><b>iPhone / iCloud:</b> in the Calendar app tap Calendars → ⓘ next to a calendar → turn on <i>Public Calendar</i> → Share Link → Copy.</p>
            <p className="mt-2"><b>Outlook:</b> Settings → Calendar → Shared calendars → Publish a calendar → copy the ICS link.</p>
            <p className="mt-2 text-muted">These addresses are private keys to your calendar. Neurotica fetches them through its own server and keeps the events only on this device.</p>
          </details>
        </Card>
      </Section>
    </div>
  );
}
