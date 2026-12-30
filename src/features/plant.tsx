// Plant — lifestyle: plants, books, movies.
import { talkAbout } from '../assistant/open';
import { relLower } from '../core/time';
import { useState } from 'react';
import { Droplets } from 'lucide-react';
import type { Book, Movie, Plant } from '../core/types';
import { act, useApp } from '../store/store';
import * as A from '../core/actions';
import { plantDueDate } from '../core/derive';
import { daysBetween, fmtDate } from '../core/time';
import { uid } from '../core/ids';
import { deletePhoto } from '../services/photos';
import { Badge, Bar, Button, Card, Empty, Photo, Section, Segmented, Sheet, Stars, Field } from '../ui/kit';
import { FormSheet } from '../ui/forms';
import { AddButton, ListCard, Row } from './shared';
import { useToday } from './planning';

// ── Plants ──────────────────────────────────────────────────
const ACTIONS = [{ v: 'water', l: '💧 Water' }, { v: 'fertilise', l: '🌱 Fertilise' }, { v: 'repot', l: '🪴 Repot' }, { v: 'prune', l: '✂️ Prune' }, { v: 'note', l: '📝 Note' }] as const;

export function PlantsTracker({ param }: { param?: string }) {
  const s = useApp(); const today = useToday();
  const [edit, setEdit] = useState<Plant | null>(null);
  const [open, setOpen] = useState<string | null>(param ?? null);
  const [note, setNote] = useState('');
  const plant = open ? s.plants.find((p) => p.id === open) : undefined;
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        {s.plants.map((p) => {
          const due = plantDueDate(p);
          const late = due < today; const now = due === today;
          return (
            <Card key={p.id} onClick={() => setOpen(p.id)} className="!p-3">
              {p.photoId ? <Photo id={p.photoId} className="h-28 w-full rounded-2xl" /> : <div className="h-28 rounded-2xl bg-good/10 grid place-items-center text-5xl" aria-hidden>🪴</div>}
              <div className="font-bold mt-2 truncate">{p.name}</div>
              <div className="text-xs text-muted truncate">{p.species ?? 'Plant'}</div>
              <div className="mt-1.5">{late ? <Badge tone="bad">Thirsty · {-daysBetween(today, due)}d late</Badge> : now ? <Badge tone="warn">Water today</Badge> : <Badge>Water {relLower(due, today)}</Badge>}</div>
            </Card>
          );
        })}
      </div>
      {!s.plants.length && <Empty icon="🪴" title="No plants yet" />}
      <AddButton onClick={() => setEdit({ id: uid('pt'), name: '', waterEveryDays: 7, log: [], createdOn: today })}>Add plant</AddButton>
      <p className="text-xs text-muted mt-3 px-1">Watering days become recurring tasks on your calendar and in your check-ins.</p>
      <Sheet open={!!plant} onClose={() => setOpen(null)} title={plant ? `🪴 ${plant.name}` : ''}>
        {plant && (() => {
          const due = plantDueDate(plant);
          const last = [...plant.log].filter((l) => l.action === 'water').sort((a, b) => b.date.localeCompare(a.date))[0];
          const progress = last ? Math.min(1, daysBetween(last.date, today) / plant.waterEveryDays) : 1;
          return (<>
            {plant.photoId && <Photo id={plant.photoId} className="w-full h-48 rounded-2xl mb-3" />}
            <div className="text-sm text-muted">{[plant.species, plant.location, plant.light].filter(Boolean).join(' · ')}</div>
            <div className="mt-3"><Bar value={progress} color={due <= today ? 'rgb(var(--bad))' : '#7aa6c2'} /></div>
            <div className="text-sm mt-1">Every {plant.waterEveryDays} days · next {relLower(due, today)}{last ? ` · last watered ${relLower(last.date, today)}` : ''}</div>
            <Button block size="lg" variant="primary" className="mt-4" onClick={() => act(A.logPlant, plant.id, 'water')}><Droplets size={18} /> Watered it</Button>
            <div className="grid grid-cols-2 gap-2 mt-2">{ACTIONS.slice(1, 4).map((a) => <Button key={a.v} size="sm" onClick={() => act(A.logPlant, plant.id, a.v)}>{a.l}</Button>)}</div>
            <div className="flex gap-2 mt-2"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (new leaf! yellowing…)" aria-label="Care note" /><Button onClick={() => { if (note.trim()) { act(A.logPlant, plant.id, 'note', note.trim()); setNote(''); } }}>Log</Button></div>
            <Section title="Care history">
              <ListCard>{[...plant.log].reverse().slice(0, 30).map((l) => <Row key={l.id} title={ACTIONS.find((a) => a.v === l.action)?.l ?? l.action} sub={`${fmtDate(l.date)}${l.note ? ` · ${l.note}` : ''}`} />)}</ListCard>
              {!plant.log.length && <p className="text-sm text-muted">Nothing logged yet.</p>}
            </Section>
            {plant.notes && <p className="text-sm mt-3 whitespace-pre-wrap">{plant.notes}</p>}
            <Button block className="mt-4" onClick={() => { setEdit(plant); setOpen(null); }}>Edit profile</Button>
          </>);
        })()}
      </Sheet>
      {edit && <FormSheet title="Plant" value={edit} fields={[
        { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'species', label: 'Species', type: 'text' }, { key: 'photoId', label: 'Photo', type: 'photo' },
        { key: 'location', label: 'Where it lives', type: 'text' }, { key: 'light', label: 'Light', type: 'text', placeholder: 'Bright indirect, low…' },
        { key: 'waterEveryDays', label: 'Water every', type: 'number', min: 1, max: 90, suffix: 'days' }, { key: 'alarm', label: 'Alarm', type: 'alarm' }, { key: 'notes', label: 'Care notes', type: 'textarea' },
      ]} onClose={() => setEdit(null)} onSave={(p) => act(A.upsert, 'plants', p)} onDelete={s.plants.some((p) => p.id === edit.id) ? () => { void deletePhoto(edit.photoId); act(A.remove, 'plants', edit.id); } : undefined} />}
    </div>
  );
}

// ── Books ───────────────────────────────────────────────────
const BOOK_STATUS = [{ value: 'reading', label: 'Reading' }, { value: 'want', label: 'Want to read' }, { value: 'finished', label: 'Finished' }, { value: 'dnf', label: 'Didn’t finish' }] as const;
export function BooksTracker() {
  const s = useApp(); const today = useToday();
  const [tab, setTab] = useState<Book['status']>('reading');
  const [edit, setEdit] = useState<Book | null>(null);
  const [page, setPage] = useState<Book | null>(null);
  const list = s.books.filter((b) => b.status === tab);
  const lists = [...new Set(list.map((b) => b.list || 'Unsorted'))];
  const year = today.slice(0, 4);
  const finished = s.books.filter((b) => b.status === 'finished' && b.finishedOn?.startsWith(year)).length;
  return (
    <div>
      <Card><span className="font-display text-2xl font-semibold">{finished}</span> <span className="text-muted">book{finished === 1 ? '' : 's'} finished in {year}</span></Card>
      <div className="mt-3 overflow-x-auto no-scrollbar"><Segmented value={tab} onChange={setTab} size="sm" options={BOOK_STATUS.map((x) => ({ value: x.value, label: x.label }))} /></div>
      {lists.map((l) => (
        <Section key={l} title={l}>
          <ListCard>{list.filter((b) => (b.list || 'Unsorted') === l).map((b) => (
            <Row key={b.id} onClick={() => setEdit(b)} title={b.title} sub={<span className="flex flex-col gap-1">
              <span>{b.author}{b.pages ? ` · ${b.pages} pages` : ''}</span>
              {b.status === 'reading' && b.pages ? <span className="flex items-center gap-2"><span className="flex-1"><Bar value={(b.page ?? 0) / b.pages} /></span><span>{Math.round((b.page ?? 0) / b.pages * 100)}%</span></span> : null}
              {b.rating ? <Stars value={b.rating} size={14} /> : null}
            </span>} right={b.status === 'reading' ? <Button size="sm" onClick={() => setPage(b)}>Page</Button> : b.status === 'finished' ? <Button size="sm" onClick={() => talkAbout('books', b.id)}>{b.review ? 'Update review' : 'Review'}</Button> : undefined} />
          ))}</ListCard>
        </Section>
      ))}
      {!list.length && <div className="mt-4"><Empty icon="📚" title="Nothing here" /></div>}
      <AddButton onClick={() => setEdit({ id: uid('bk'), title: '', status: tab })}>Add book</AddButton>
      {page && <PageSheet b={page} onClose={() => setPage(null)} />}
      {edit && <FormSheet title="Book" value={edit} fields={[
        { key: 'title', label: 'Title', type: 'text', required: true }, { key: 'author', label: 'Author', type: 'text' },
        { key: 'status', label: 'Status', type: 'chips', options: BOOK_STATUS.map((x) => ({ value: x.value, label: x.label })) },
        { key: 'list', label: 'List', type: 'text', placeholder: 'Book club, summer reads…' }, { key: 'pages', label: 'Pages', type: 'number', min: 1, max: 5000 },
        { key: 'page', label: 'Current page', type: 'number', min: 0, max: 5000, show: (b) => b.status === 'reading' },
        { key: 'startedOn', label: 'Started', type: 'date', show: (b) => b.status !== 'want' }, { key: 'finishedOn', label: 'Finished', type: 'date', show: (b) => b.status === 'finished' },
        { key: 'rating', label: 'Rating', type: 'rating', show: (b) => b.status === 'finished' || b.status === 'dnf' }, { key: 'notes', label: 'Notes & quotes', type: 'textarea' },
      ]} onClose={() => setEdit(null)} onSave={(b) => act(A.upsert, 'books', { ...b, finishedOn: b.status === 'finished' ? b.finishedOn ?? today : b.finishedOn, startedOn: b.status === 'reading' ? b.startedOn ?? today : b.startedOn })} onDelete={s.books.some((b) => b.id === edit.id) ? () => act(A.remove, 'books', edit.id) : undefined} />}
    </div>
  );
}
function PageSheet({ b, onClose }: { b: Book; onClose: () => void }) {
  const [p, setP] = useState(b.page ?? 0);
  const today = useToday();
  return (
    <Sheet open onClose={onClose} title={b.title}>
      <Field label={`Page${b.pages ? ` (of ${b.pages})` : ''}`}><input type="number" inputMode="numeric" min={0} max={b.pages} value={p} onChange={(e) => setP(Math.max(0, Number(e.target.value) || 0))} /></Field>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Button variant="primary" onClick={() => { act(A.upsert, 'books', { ...b, page: b.pages ? Math.min(p, b.pages) : p }); onClose(); }}>Save</Button>
        <Button onClick={() => { act(A.upsert, 'books', { ...b, status: 'finished', page: b.pages ?? p, finishedOn: today }); onClose(); }}>Finished it!</Button>
      </div>
    </Sheet>
  );
}

// ── Movies ──────────────────────────────────────────────────
export function MoviesTracker() {
  const s = useApp(); const today = useToday();
  const [tab, setTab] = useState<Movie['status']>('watchlist');
  const [edit, setEdit] = useState<Movie | null>(null);
  const list = s.movies.filter((m) => m.status === tab).sort((a, b) => (b.watchedOn ?? '').localeCompare(a.watchedOn ?? ''));
  const lists = [...new Set(list.map((m) => m.list || (tab === 'watchlist' ? 'Watchlist' : 'Watched')))];
  return (
    <div>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'watchlist', label: 'Watchlist' }, { value: 'watched', label: 'Watched' }]} />
      {lists.map((l) => (
        <Section key={l} title={l}>
          <ListCard>{list.filter((m) => (m.list || (tab === 'watchlist' ? 'Watchlist' : 'Watched')) === l).map((m) => (
            <Row key={m.id} onClick={() => setEdit(m)} title={`${m.title}${m.year ? ` (${m.year})` : ''}`} sub={<span className="flex gap-2 items-center">{m.watchedOn && <span>{fmtDate(m.watchedOn)}</span>}{m.rating ? <Stars value={m.rating} size={14} /> : null}{m.notes && <span className="truncate">{m.notes}</span>}</span>}
              right={m.status === 'watchlist' ? <Button size="sm" onClick={() => setEdit({ ...m, status: 'watched', watchedOn: today })}>Watched</Button> : <Button size="sm" onClick={() => talkAbout('movies', m.id)}>{m.review ? 'Update review' : 'Review'}</Button>} />
          ))}</ListCard>
        </Section>
      ))}
      {!list.length && <div className="mt-4"><Empty icon="🎬" title={tab === 'watchlist' ? 'Watchlist is empty' : 'Nothing watched yet'} /></div>}
      <AddButton onClick={() => setEdit({ id: uid('mv'), title: '', status: tab, kind: 'movie' })}>Add movie, show, podcast…</AddButton>
      {edit && <FormSheet title="Movie" value={edit} fields={[
        { key: 'title', label: 'Title', type: 'text', required: true },
        { key: 'kind', label: 'Type', type: 'chips', options: [{ value: 'movie', label: 'Movie' }, { value: 'show', label: 'TV show' }, { value: 'episode', label: 'Episode' }, { value: 'documentary', label: 'Documentary' }, { value: 'youtube', label: 'YouTube' }, { value: 'podcast', label: 'Podcast' }, { value: 'music', label: 'Music' }, { value: 'album', label: 'Album' }, { value: 'game', label: 'Game' }, { value: 'other', label: 'Other' }] },
        { key: 'year', label: 'Year', type: 'number', min: 1880, max: 2100 },
        { key: 'status', label: 'Status', type: 'chips', options: [{ value: 'watchlist', label: 'Want to watch' }, { value: 'watched', label: 'Watched' }] },
        { key: 'list', label: 'List', type: 'text', placeholder: 'Date night, comfort movies…' }, { key: 'watchedOn', label: 'Watched on', type: 'date', show: (m) => m.status === 'watched' },
        { key: 'rating', label: 'Rating', type: 'rating', show: (m) => m.status === 'watched' }, { key: 'notes', label: 'Notes', type: 'textarea' },
        { key: 'review', label: 'Your review', type: 'custom', show: (m) => !!m.review, render: (m) => <p className="whitespace-pre-line text-sm">{m.review?.text}</p> },
      ]} onClose={() => setEdit(null)} onSave={(m) => act(A.upsert, 'movies', m)} onDelete={s.movies.some((m) => m.id === edit.id) ? () => act(A.remove, 'movies', edit.id) : undefined} />}
    </div>
  );
}

