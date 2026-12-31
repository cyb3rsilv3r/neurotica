// New year check-in: Neura asks a few questions about the year ahead, one at a
// time, and files the answers into the year plan. Answers stay on the device.
import { act, getState as S, now as clock } from '../store/store';
import * as A from '../core/actions';
import { dateKey } from '../core/time';
import { io } from './engine';
import { getPeriod, setPeriod } from '../features/periods';
import { saveGoal } from '../features/goals/model';

export const YEAR_CHECKIN = /^(?:(?:new year(?:'?s)?|year(?:ly)?|nye?) ?check[- ]?in|resolutions?|my resolutions|(?:new year(?:'?s)? )?resolutions? check[- ]?in|what are my resolutions)$/i;

/** Late December means next year; otherwise this one. */
export function checkInYear(today = dateKey(clock())): string {
  const y = Number(today.slice(0, 4));
  return today.slice(5) >= '12-15' ? String(y + 1) : String(y);
}

/** Split an answer into lines (new lines or semicolons), trimmed, no blanks. */
export const lines = (t: string) => t.split(/\n|;/).map((x) => x.trim().replace(/^[-•*]\s*/, '')).filter(Boolean);

/** Add lines to a year-plan section, skipping ones already there. */
export function addLines(year: string, section: string, items: string[]) {
  if (!items.length) return;
  setPeriod(year, 'year', (p) => {
    const have = lines(p.sections[section] ?? '');
    const add = items.filter((x) => !have.some((h) => h.toLowerCase() === x.toLowerCase()));
    p.sections = { ...p.sections, [section]: [...have, ...add].join('\n') };
  });
}

const Q: { key: string; ask: string; ph: string; many: boolean }[] = [
  { key: 'word', ask: 'What’s your slogan or motto for the year? Something you’d want on a mug 🫖', ph: 'e.g. Done is better than perfect', many: false },
  { key: 'start', ask: 'What do you want to START this year? A habit, a hobby, a project, anything.', ph: 'One thing per message', many: true },
  { key: 'finish', ask: 'What do you want to FINISH? Something half-done you’d love to close out.', ph: 'One thing per message', many: true },
  { key: 'leave', ask: 'Anything you want to STOP or leave behind?', ph: 'One thing per message', many: true },
  { key: 'strive', ask: 'And what do you want to strive for? Bigger hopes, or how you want the year to feel.', ph: 'One thing per message', many: true },
];

const NICE = ['Love that. Anything else?', 'Ooh, good one. Anything else?', 'Noted ♡ Anything else?', 'Yes! Anything else?'];

export async function yearCheckIn() {
  const year = checkInYear();
  io.setMode('wizard');
  const go = await io.ask(`New year check-in for ${year} ✨ Five quick questions. Skip anything you like.`, { kind: 'choice', options: [{ label: 'Let’s go', value: 'go' }, { label: `Look back on ${Number(year) - 1} first`, value: 'recap' }, { label: 'Later', value: 'later' }] });
  if (go !== 'go') { io.idle(); if (go === 'recap') { const { send } = await import('./engine'); await send('year in review', false); } else io.say('Okay. Say “new year check-in” whenever you’re ready.'); return; }
  const got: Record<string, string[]> = {};
  for (const q of Q) {
    const items: string[] = [];
    let prompt = q.ask;
    for (let n = 0; n < (q.many ? 6 : 1); n++) {
      const a = await io.ask(prompt, { kind: 'text', placeholder: q.ph, skipLabel: n ? 'That’s all' : 'Skip' });
      const txt = typeof a === 'string' && !a.startsWith('__ctl:') ? a.trim() : '';
      if (!txt) break;
      items.push(...(q.many ? lines(txt) : [txt]));
      prompt = n === 0 ? NICE[(Q.indexOf(q) + items.length) % NICE.length] : 'Anything else?';
    }
    if (items.length) { got[q.key] = items; if (q.key === 'word') setPeriod(year, 'year', (p) => { p.sections = { ...p.sections, word: items[0] }; }); else addLines(year, q.key, items); }
  }
  const goalish = [...(got.start ?? []), ...(got.finish ?? []), ...(got.strive ?? [])];
  if (goalish.length) {
    const pick = await io.ask('Want any of these as real goals, so they show up in Goals and your planning?', { kind: 'multi', options: goalish.map((t) => ({ label: t, value: t })), doneLabel: 'Make goals' });
    const chosen = Array.isArray(pick) ? (pick as string[]) : [];
    for (const t of chosen) saveGoal({ title: t, timeframe: 'year', startDate: `${year}-01-01`, targetDate: `${year}-12-31`, type: 'open' });
    if (chosen.length) io.say(`🎯 Added ${chosen.length} goal${chosen.length > 1 ? 's' : ''}.`);
  }
  io.idle();
  const p = getPeriod(S(), year, 'year');
  const motto = p.sections.word;
  const n = (got.start?.length ?? 0) + (got.finish?.length ?? 0) + (got.leave?.length ?? 0) + (got.strive?.length ?? 0);
  if (!motto && !n) { io.say('Nothing saved, and that’s fine. Come back to it whenever.'); return; }
  io.show({ kind: 'suggest', text: `${motto ? `“${motto}” ✨ ` : ''}Saved to your ${year} plan${n ? ` (${n} thing${n > 1 ? 's' : ''})` : ''}. Happy new year 🎆`, options: [{ label: 'Open the year plan', value: 'open' }], onPick: () => { act(A.go, { view: 'tracker', cat: 'planning' as never, tracker: 'year' }); window.dispatchEvent(new Event('neurotica:close-assistant')); } });
}
