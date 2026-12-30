// Open the assistant from any screen and start a conversation in it.
import { interviewMedia } from './reflect';
import { io } from './engine';

function openPanel() { document.querySelector<HTMLButtonElement>('.asst-btn')?.click(); }

/** "Review" buttons on media: open the assistant and interview. */
export function talkAbout(coll: 'books' | 'movies', id: string) {
  openPanel();
  setTimeout(async () => { io.setMode('wizard'); try { await interviewMedia({ coll, id }, 'regular'); } finally { io.idle(); } }, 150);
}
