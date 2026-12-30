// Life archive: everything you documented, in one timeline you can browse
// by day, week, month or year, search and filter. `archiveEntries` is the
// export-ready shape (for printable pages, scrapbooks and yearbooks later).
import { useMemo, useState } from 'react';
import type { AppState, DateKey } from '../core/types';
import { useApp } from '../store/store';
import { addDays, dateKey } from '../core/time';
import { usePhoto } from '../services/photos';
import { Button, Card, cx } from '../ui/kit';

export interface ArchiveEntry { date: DateKey; kind: 'event' | 'photo' | 'journal' | 'note' | 'review' | 'outfit' | 'meal' | 'trophy' | 'purchase' | 'goal' | 'recap' | 'day'; icon: string; title: string; text?: string; photoId?: string; people?: string[]; ref?: string }
const KINDS: [ArchiveEntry['kind'], string][] = [['event', 'Plans'], ['photo', 'Photos'], ['journal', 'Journal'], ['note', 'Notes'], ['review', 'Reviews'], ['outfit', 'Outfits'], ['meal', 'Meals'], ['trophy', 'Trophies'], ['purchase', 'Purchases'], ['goal', 'Goals'], ['recap', 'Recaps']];

/** Everything documented between two dates, newest first. */
export function archiveEntries(s: AppState, from: DateKey, to: DateKey): ArchiveEntry[] {
  const inR = (d?: string) => !!d && d >= from && d <= to;
  const out: ArchiveEntry[] = [];
  const people = (t: string) => [...t.matchAll(/\bwith ([A-Z][a-z]+(?: and [A-Z][a-z]+)?)/g)].flatMap((m) => m[1].split(' and '));
  for (const e of s.events) if (e.schedule.rec.kind === 'none' && inR(e.schedule.start)) out.push({ date: e.schedule.start, kind: e.notes ? 'note' : 'event', icon: '📅', title: e.title, text: e.notes, people: people(e.title), ref: `event:${e.id}` });
  for (const [d, j] of Object.entries(s.journal)) if (inR(d) && j.text?.trim()) out.push({ date: d, kind: 'journal', icon: '📔', title: 'Journal', text: j.text });
  for (const p of s.photos) if (inR(p.date) && p.photoId) out.push({ date: p.date, kind: 'photo', icon: '📸', title: p.note || (p.kind === 'skin' ? 'Skin diary' : 'Photo'), photoId: p.photoId });
  for (const b of s.books) if (inR(b.finishedOn)) out.push({ date: b.finishedOn!, kind: 'review', icon: '📚', title: `Finished ${b.title}${b.rating ? ` · ${'★'.repeat(Math.round(b.rating))}` : ''}`, text: b.review?.text ?? b.notes });
  for (const m of s.movies) if (inR(m.watchedOn)) out.push({ date: m.watchedOn!, kind: 'review', icon: '🎬', title: `${m.title}${m.rating ? ` · ${'★'.repeat(Math.round(m.rating))}` : ''}`, text: m.review?.text ?? m.notes });
  for (const o of s.ootdLog) if (inR(o.date)) out.push({ date: o.date, kind: 'outfit', icon: '👗', title: (s.outfits ?? []).find((x) => x.id === o.outfitId)?.name ?? 'Outfit', text: o.note, photoId: o.photoId });
  for (const f of s.food) if (inR(f.date) && (f.notes || f.photoId)) out.push({ date: f.date, kind: 'meal', icon: '🍽️', title: f.text, text: f.notes, photoId: f.photoId });
  for (const t of s.trophies ?? []) if (inR(t.date)) out.push({ date: t.date, kind: 'trophy', icon: t.icon, title: t.title, text: t.reflection ?? t.description, photoId: t.photoIds?.[0] });
  for (const x of s.transactions) if (inR(x.date) && x.notes) out.push({ date: x.date, kind: 'purchase', icon: '🛍️', title: x.note ?? x.category, text: x.notes });
  for (const g of s.goals ?? []) if (inR(g.completedOn)) out.push({ date: g.completedOn!, kind: 'goal', icon: '🎯', title: `Goal reached: ${g.title}`, text: g.reflections?.join('\n\n') });
  for (const t of s.tasks) if (t.notes?.includes('— ') && Object.keys(s.completions).some((k) => k.startsWith(`task:${t.id}@`) && inR(dateKey(s.completions[k].at)))) out.push({ date: dateKey(s.completions[Object.keys(s.completions).find((k) => k.startsWith(`task:${t.id}@`))!].at), kind: 'note', icon: '📝', title: t.title, text: t.notes });
  for (const p of Object.values(s.periods ?? {})) if (p.recapDoneAt && inR(dateKey(p.recapDoneAt))) out.push({ date: dateKey(p.recapDoneAt), kind: 'recap', icon: '🗓️', title: `${p.kind === 'month' ? 'Monthly' : 'Yearly'} recap: ${p.key}`, text: (p.recap ?? []).filter((x) => x.a.trim()).map((x) => `${x.q} ${x.a}`).join('\n') });
  for (const [d, n] of Object.entries(s.night)) if (inR(d) && n.mood) out.push({ date: d, kind: 'day', icon: n.mood, title: 'How the day felt' });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

type Span = 'day' | 'week' | 'month' | 'year';
function range(span: Span, anchor: DateKey): [DateKey, DateKey] {
  const d = new Date(`${anchor}T12:00:00`);
  if (span === 'day') return [anchor, anchor];
  if (span === 'week') { const back = (d.getDay() + 6) % 7; const a = addDays(anchor, -back); return [a, addDays(a, 6)]; }
  if (span === 'month') return [dateKey(+new Date(d.getFullYear(), d.getMonth(), 1)), dateKey(+new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
}
function shift(span: Span, anchor: DateKey, n: number): DateKey {
  const d = new Date(`${anchor}T12:00:00`);
  if (span === 'day') return addDays(anchor, n);
  if (span === 'week') return addDays(anchor, 7 * n);
  if (span === 'month') return dateKey(+new Date(d.getFullYear(), d.getMonth() + n, 1));
  return `${d.getFullYear() + n}-01-01`;
}

export function ArchiveTracker() {
  const s = useApp();
  const [span, setSpan] = useState<Span>('month'); const [anchor, setAnchor] = useState(dateKey(Date.now()));
  const [q, setQ] = useState(''); const [kinds, setKinds] = useState<string[]>([]);
  const [a, b] = range(span, anchor);
  const all = useMemo(() => archiveEntries(s, a, b), [s, a, b]);
  const shown = all.filter((e) => (!kinds.length || kinds.includes(e.kind) || (kinds.includes('note') && e.kind === 'event' && e.text)) && (!q || `${e.title} ${e.text ?? ''} ${(e.people ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const byDay = shown.reduce<Record<string, ArchiveEntry[]>>((m, e) => ((m[e.date] ??= []).push(e), m), {});
  const label = span === 'day' ? new Date(`${a}T12:00:00`).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : span === 'week' ? `Week of ${new Date(`${a}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : span === 'month' ? new Date(`${a}T12:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' }) : a.slice(0, 4);
  return (
    <div>
      <h2 className="text-3xl"><span className="serif-italic">Life archive</span></h2>
      <p className="text-muted text-sm mt-1">Everything you’ve documented, in one place.</p>
      <div className="grid grid-cols-4 gap-1.5 mt-3">{(['day', 'week', 'month', 'year'] as Span[]).map((x) => <button key={x} type="button" aria-pressed={span === x} onClick={() => setSpan(x)} className={cx('rounded-xl border-2 min-h-10 text-sm font-bold capitalize', span === x ? 'bg-accent text-accentInk border-accent' : 'border-line')}>{x}</button>)}</div>
      <div className="flex items-center justify-between mt-2">
        <button type="button" aria-label="Earlier" onClick={() => setAnchor(shift(span, anchor, -1))} className="h-11 w-11 grid place-items-center rounded-full border-2 border-line">‹</button>
        <div className="font-bold text-center">{label}</div>
        <button type="button" aria-label="Later" onClick={() => setAnchor(shift(span, anchor, 1))} className="h-11 w-11 grid place-items-center rounded-full border-2 border-line">›</button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search words or people" aria-label="Search the archive" className="w-full mt-2" />
      <div className="flex flex-wrap gap-1.5 mt-2">{KINDS.map(([k, l]) => { const on = kinds.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => setKinds(on ? kinds.filter((x) => x !== k) : [...kinds, k])} className={cx('rounded-full border-2 px-2.5 min-h-8 text-xs font-bold', on ? 'border-accent text-accent' : 'border-line text-muted')}>{l}</button>; })}</div>
      <div className="mt-3 space-y-3">
        {Object.entries(byDay).map(([d, list]) => (
          <div key={d}>
            <button type="button" onClick={() => { setSpan('day'); setAnchor(d); }} className="text-xs font-bold uppercase tracking-wide text-muted min-h-8">{new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</button>
            <div className="space-y-1.5">{list.map((e, i) => <Entry key={i} e={e} />)}</div>
          </div>
        ))}
        {!shown.length && <Card><p className="text-sm text-muted">{all.length ? 'Nothing matches.' : 'Nothing documented here yet. Reflections, photos, journal entries and reviews all show up here.'}</p></Card>}
      </div>
      {all.length > 0 && <div className="grid grid-cols-2 gap-2 mt-4">
        <Button size="sm" onClick={() => { const blob = new Blob([JSON.stringify({ from: a, to: b, entries: all }, null, 2)], { type: 'application/json' }); const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = `neurotica-archive-${a}.json`; el.click(); }}>Download (JSON)</Button>
        <Button size="sm" onClick={() => window.print()}>Print this view</Button>
      </div>}
    </div>
  );
}

function Entry({ e }: { e: ArchiveEntry }) {
  const src = usePhoto(e.photoId);
  return (
    <Card className="!p-3">
      <div className="flex gap-2"><span className="text-xl">{e.icon}</span><div className="flex-1 min-w-0"><div className="font-bold">{e.title}</div>{e.text && <p className="text-sm whitespace-pre-line mt-0.5 line-clamp-6">{e.text}</p>}</div></div>
      {src && <img src={src} alt="" className="mt-2 rounded-xl max-h-64 w-full object-cover" />}
    </Card>
  );
}
