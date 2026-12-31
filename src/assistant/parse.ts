// ─────────────────────────────────────────────────────────────
// Rule-based understanding for the assistant. No AI, no network:
// a message is split into clauses, each clause is matched against
// patterns, and dates, times and amounts are pulled out. Anything
// it can't place becomes an `inbox` item, so nothing is ever lost.
// ─────────────────────────────────────────────────────────────
import type { DateKey, HHMM } from '../core/types';
import { addDays, weekday } from '../core/time';

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';
export type WaterUnit = 'glass' | 'ml' | 'oz';

export type Intent =
  | { k: 'water'; amount: number; unit: WaterUnit; text: string }
  | { k: 'expense'; amount?: number; note: string; category: string; date: DateKey; text: string }
  | { k: 'income'; amount?: number; note: string; date: DateKey; text: string }
  | { k: 'task'; title: string; due?: DateKey; time?: HHMM; remind: boolean; homework: boolean; text: string }
  | { k: 'event'; title: string; date?: DateKey; time?: HHMM; endTime?: HHMM; ambiguous?: boolean; kind: 'appointment' | 'event' | 'work' | 'social' | 'class' | 'errand'; text: string }
  | { k: 'done'; query: string; text: string }
  | { k: 'meds'; query?: string; text: string }
  | { k: 'shop'; items: string[]; text: string }
  | { k: 'food'; what: string; meal: Meal; text: string }
  | { k: 'journal'; body: string; text: string }
  | { k: 'plant'; query: string; text: string }
  | { k: 'watched'; title: string; text: string }
  | { k: 'reading'; title: string; finished: boolean; text: string }
  | { k: 'move'; query: string; to: DateKey; text: string }
  | { k: 'inbox'; body: string; text: string }
  /** Talk, not a thing to save ("okay so", "I'm so tired", "I have loads to do"). */
  | { k: 'chat'; text: string };

// ── small helpers ───────────────────────────────────────────
const tidy = (x: string) => x.replace(/\s+/g, ' ').replace(/^[\s,.;:–-]+|[\s,.;:!?–-]+$/g, '').trim();
const cap = (x: string) => (x ? x[0].toUpperCase() + x.slice(1) : x);
const pad = (n: number) => String(n).padStart(2, '0');
const NUM_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, few: 3, half: 0.5 };
const toNum = (w: string) => (w in NUM_WORDS ? NUM_WORDS[w] : Number(w));

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_RE = '(sun|mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|urday|sday)?';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// ── dates & times ───────────────────────────────────────────
/** Pulls a date out of the text. Returns the date and the text without it. */
export function takeDate(text: string, today: DateKey): { date?: DateKey; rest: string; tonight?: boolean } {
  let m: RegExpMatchArray | null;
  const cut = (re: RegExp) => tidy(text.replace(re, ' '));
  if ((m = text.match(/\b(the )?day after (tomorrow|tmrw|tmr)\b/i))) return { date: addDays(today, 2), rest: cut(/\b(the )?day after (tomorrow|tmrw|tmr)\b/i) };
  if ((m = text.match(/\b(tomorrow|tmrw|tmr|tmrw?)\b/i))) return { date: addDays(today, 1), rest: cut(/\b(by |on |for )?(tomorrow|tmrw|tmr)\b/i) };
  if ((m = text.match(/\btonight\b/i))) return { date: today, rest: cut(/\btonight\b/i), tonight: true };
  if ((m = text.match(/\b(today|this (morning|afternoon|evening))\b/i))) return { date: today, rest: cut(/\b(by |for )?today\b/i) };
  if ((m = text.match(/\bnext week\b/i))) return { date: addDays(today, 7), rest: cut(/\b(by |for )?next week\b/i) };
  if ((m = text.match(/\bin (\d+|a|an|one|two|three|four|five|six|seven|couple of) (day|days|week|weeks)\b/i))) {
    const n = toNum(m[1].replace(' of', '').toLowerCase()) * (m[2].startsWith('week') ? 7 : 1);
    return { date: addDays(today, n), rest: cut(new RegExp(m[0], 'i')) };
  }
  const dayRe = new RegExp(`\\b(on |by |this |next |for )?(this |next )?${DAY_RE}\\b`, 'i');
  if ((m = text.match(dayRe))) {
    const idx = DAYS.findIndex((d) => d.startsWith(m![3].toLowerCase().slice(0, 3)));
    let diff = (idx - weekday(today) + 7) % 7;
    if (diff === 0) diff = 7; // "friday" on a Friday means next Friday
    return { date: addDays(today, diff), rest: cut(dayRe) };
  }
  const monRe = new RegExp(`\\b(on |by )?(${MONTHS.join('|')})[a-z]*\\.? (\\d{1,2})(st|nd|rd|th)?\\b`, 'i');
  if ((m = text.match(monRe))) return { date: nextDate(today, MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)) + 1, Number(m[3])), rest: cut(monRe) };
  const slashRe = /\b(on |by )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/;
  if ((m = text.match(slashRe))) {
    const y = m[4] ? (m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4])) : undefined;
    const mo = Number(m[2]), d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return { date: y ? `${y}-${pad(mo)}-${pad(d)}` : nextDate(today, mo, d), rest: cut(slashRe) };
  }
  if ((m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) return { date: m[0], rest: cut(/\b\d{4}-\d{2}-\d{2}\b/) };
  return { rest: text };
}
function nextDate(today: DateKey, month: number, day: number): DateKey {
  const y = Number(today.slice(0, 4));
  const k = `${y}-${pad(month)}-${pad(day)}`;
  return k < today ? `${y + 1}-${pad(month)}-${pad(day)}` : k;
}

/** Pulls a clock time out of the text. Bare "at 3" means 3 pm (1–7) or am (8–12). */
export function takeTime(text: string): { time?: HHMM; rest: string } {
  let m: RegExpMatchArray | null;
  const cut = (re: RegExp) => tidy(text.replace(re, ' '));
  if ((m = text.match(/\b(at |by )?(noon|midday)\b/i))) return { time: '12:00', rest: cut(/\b(at |by )?(noon|midday)\b/i) };
  if ((m = text.match(/\b(at |by )?midnight\b/i))) return { time: '23:59', rest: cut(/\b(at |by )?midnight\b/i) };
  const ampm = /\b(at |by |@ ?)?(\d{1,2})(?::(\d{2}))? ?(a\.?m\.?|p\.?m\.?)(?=\W|$)/i;
  if ((m = text.match(ampm))) {
    let h = Number(m[2]) % 12; if (/p/i.test(m[4])) h += 12;
    return { time: `${pad(h)}:${m[3] ?? '00'}`, rest: cut(ampm) };
  }
  const h24 = /\b(at |by |@ ?)?([01]?\d|2[0-3]):([0-5]\d)\b/;
  if ((m = text.match(h24))) return { time: `${pad(Number(m[2]))}:${m[3]}`, rest: cut(h24) };
  const bare = /\b(at|by|@) ?(\d{1,2})\b(?!\s*(dollars|bucks|%|glasses|cups|ml|oz|pages|minutes|mins|hours))/i;
  if ((m = text.match(bare))) {
    const n = Number(m[2]);
    if (n >= 1 && n <= 12) return { time: `${pad(n <= 7 ? n + 12 : n === 12 ? 12 : n)}:00`, rest: cut(bare) };
  }
  if (/\bin the morning\b/i.test(text)) return { time: '09:00', rest: cut(/\bin the morning\b/i) };
  if (/\bthis morning\b/i.test(text)) return { time: '09:00', rest: cut(/\bthis morning\b/i) };
  if (/\b(in the |this )?afternoon\b/i.test(text)) return { time: '14:00', rest: cut(/\b(in the |this )?afternoon\b/i) };
  if (/\b(in the |this )?evening\b/i.test(text)) return { time: '18:00', rest: cut(/\b(in the |this )?evening\b/i) };
  return { rest: text };
}

/** "from 3 to 9", "3-9pm", "9am to 5pm". `ambiguous` when neither end says am/pm. */
export function takeRange(text: string): { time?: HHMM; endTime?: HHMM; ambiguous?: boolean; rest: string } {
  const re = /\b(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:to|till|until|-|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?=\W|$)/i;
  const m = text.match(re);
  if (!m) return { rest: text };
  const a = Number(m[1]), b = Number(m[4]);
  if (a > 23 || b > 23) return { rest: text };
  const ap1 = m[3]?.[0]?.toLowerCase(), ap2 = m[6]?.[0]?.toLowerCase();
  const to24 = (h: number, ap?: string, guessPm = true) => (ap ? (h % 12) + (ap === 'p' ? 12 : 0) : h > 12 ? h : guessPm && h <= 7 ? h + 12 : h);
  let h1 = to24(a, ap1 ?? (ap2 && a <= b ? ap2 : undefined)); let h2 = to24(b, ap2);
  if (!ap1 && !ap2 && h2 <= h1) h2 = b + 12 <= 23 ? b + 12 : h2; // "9 to 5" → 9:00–17:00
  return { time: `${pad(h1)}:${m[2] ?? '00'}`, endTime: `${pad(h2 % 24)}:${m[5] ?? '00'}`, ambiguous: !ap1 && !ap2, rest: tidy(text.replace(re, ' ').replace(/\bfrom\s*$/i, '')) };
}

/** "$12", "12.50 dollars", "12 bucks". */
export function takeMoney(text: string): { amount?: number; rest: string } {
  const re = /(?:\$\s?(\d+(?:[.,]\d{1,2})?))|(?:\b(\d+(?:[.,]\d{1,2})?)\s?(?:dollars?|bucks|usd)\b)/i;
  const m = text.match(re);
  if (!m) return { rest: text };
  return { amount: Number((m[1] ?? m[2]).replace(',', '.')), rest: tidy(text.replace(re, ' ')) };
}

// ── categories ──────────────────────────────────────────────
const SPEND_CATS: [RegExp, string][] = [
  [/\b(grocer|supermarket|trader joe|aldi|costco|whole foods|walmart|target run)/i, 'Groceries'],
  [/\b(lunch|dinner|breakfast|brunch|coffee|latte|starbucks|takeout|take-out|doordash|uber ?eats|grubhub|pizza|restaurant|boba|snack|food|chipotle|mcdonald)/i, 'Eating out'],
  [/\b(uber|lyft|taxi|cab|gas|petrol|metro|subway|bus|train|parking|toll|metrocard|fare)\b/i, 'Transport'],
  [/\b(rent|mortgage)\b/i, 'Housing'],
  [/\b(electric|internet|wifi|phone bill|water bill|utility|utilities)\b/i, 'Utilities'],
  [/\b(netflix|spotify|hulu|subscription|prime|icloud)\b/i, 'Subscriptions'],
  [/\b(pharmacy|medicine|meds|doctor|copay|dentist|therapy|cvs|walgreens)\b/i, 'Health'],
  [/\b(movie|concert|game|bar|drinks|club|tickets?)\b/i, 'Fun'],
  [/\b(book|textbook|tuition|class|course|school)\b/i, 'School'],
  [/\b(gift|present|birthday)\b/i, 'Gifts'],
  [/\b(clothes|shoes|amazon|shein|sephora|ulta|makeup|skincare|shopping|bought)\b/i, 'Shopping'],
];
export const spendCategory = (t: string) => SPEND_CATS.find(([re]) => re.test(t))?.[1] ?? 'Other';

// ── clause splitting ────────────────────────────────────────
// Voice typing adds full stops mid-thought ("my morning. Check. In yet"),
// and people list things with "and then", "as well as", "also"…
// So: join short fragments back up, then split on list words, then
// strip leading connectors.
/** Verbs that start a to-do. Used for splitting on "and" and for spotting tasks. */
export const ACTION_VERBS = 'add|apply|ask|bake|book|braid|brush|buy|call|cancel|change|charge|check|clean|clear|comb|cook|deep condition|defrost|detangle|do|drop off|dry|dust|email|empty|feed|file|fill|finish|fix|fold|get|go|grab|hang|hoover|iron|install|make|meal prep|message|mop|moisturise|moisturize|mow|order|organise|organize|pack|paint|pay|pick up|plan|polish|post|prep|print|put away|read|redo|renew|reply|reschedule|respond|return|review|schedule|send|set up|sew|shave|shower|sign|sort|start|study|submit|sweep|take|text|tidy|top up|trim|unload|unpack|update|vacuum|walk|wash|water|work on|wrap|write';
const VERB_RE = new RegExp(`^(?:${ACTION_VERBS})\\b`, 'i');
const STARTERS = `i|i've|ive|i'm|im|spent|spend|paid|drank|drink|had|took|buy|grab|finished|did|done|ate|watched|need|gotta|have to|watered|reading|move|push|journal|went|got|earned|made|don't forget|dont forget|${ACTION_VERBS}`;
const GERUND = '(?!(?:morning|evening|thing|nothing|something|anything|everything|spring|king|ring|string|ceiling|wedding|building|meeting|clothing|bedding|ping|wing|sibling|pudding|stuffing|icing|frosting|filling|parking|shopping)\\b)[a-z]{3,}ing';
const SPLIT = new RegExp(
  `\\s*(?:,\\s*)?\\b(?:and then|and also|as well as|along with|and after that|after that|then|also|plus)\\s+` +
  `|\\s*(?:,\\s*|\\s+)and\\s+(?=(?:${STARTERS}|${GERUND})\\b)` +
  `|\\s*,\\s*(?=(?:${STARTERS}|${GERUND})\\b)` +
  `|\\s*,?\\s+but\\s+`, 'i');
const LEAD = /^(?:(?:and|so|okay|ok|oh|um+|uh+|well|also|plus|then|but|anyway|like|alright|right|yeah)\b[\s,]*)+/i;

/** Turn "applying to this job" into "apply to this job". */
export function ungerund(x: string) {
  const m = x.match(/^([a-z]+)ing\b(.*)$/i);
  if (!m || /^(morn|even|th|noth|someth|anyth|everyth|spr|k|r|str|ceil|wedd|build|meet|cloth|bedd)$/i.test(m[1])) return x;
  let v = m[1];
  const E = /^(mak|tak|writ|bak|giv|hav|leav|mov|sav|us|chang|clos|com|driv|ric|charg|organis|organiz|moisturis|moisturiz|prepar|replac|serv|shav|tid|wip|tim|danc|hik|cleans|rins|vacuum)$/i;
  if (/(.)\1$/.test(v) && !/(ll|ss|zz|ff)$/i.test(v)) v = v.slice(0, -1); // getting → get
  else if (E.test(v) && !/vacuum/i.test(v)) v += 'e';
  return v + m[2];
}

export function splitClauses(message: string): string[] {
  // 1. Sentences, then glue voice-typing fragments ("Check." "In yet") to their neighbour.
  const sentences = message.split(/\n+|(?<=[.!?;])\s+/).map((x) => x.trim()).filter(Boolean);
  const glued: string[] = [];
  for (const x of sentences) {
    const words = x.replace(/[.!?;]+$/, '').split(/\s+/).length;
    const prev = glued[glued.length - 1];
    const startsLower = /^[a-z]/.test(x);
    if (prev && (words === 1 || (words <= 2 && !VERB_RE.test(x)) || startsLower || /^(in|yet|too|though|now|today|tonight|later|first|anyway)\b/i.test(x)) && (words === 1 || !VERB_RE.test(x))) glued[glued.length - 1] = `${prev.replace(/[.!?;]+$/, '')} ${x.replace(/^[A-Z]/, (c) => c.toLowerCase())}`;
    else if (prev && prev.replace(/[.!?;]+$/, '').split(/\s+/).length <= 2 && !VERB_RE.test(prev)) glued[glued.length - 1] = `${prev.replace(/[.!?;]+$/, '')} ${x.replace(/^[A-Z]/, (c) => c.toLowerCase())}`;
    else glued.push(x);
  }
  // 2. Split lists, 3. strip connectors, turn "-ing" list items into to-dos.
  return glued
    .flatMap((part) => {
      const bits = part.split(SPLIT).filter((x) => x != null);
      // "moisturise and braid it" stays one thing: a lone verb joins the next piece.
      const out: string[] = [];
      for (let i = 0; i < bits.length; i++) {
        const b = tidy(bits[i]);
        if (/^\w+$/.test(b) && VERB_RE.test(b) && i + 1 < bits.length && VERB_RE.test(tidy(bits[i + 1]))) { bits[i + 1] = `${b} and ${tidy(bits[i + 1]).replace(/^./, (c) => c.toLowerCase())}`; continue; }
        out.push(bits[i]);
      }
      return out;
    })
    .map((x) => tidy(tidy(x ?? '').replace(LEAD, '')))
    .map((x) => (new RegExp(`^${GERUND}\\b`, 'i').test(x) ? cap(ungerund(x)) : x))
    .filter((x) => x.length > 1)
    .map(carryIt());
}

/** "Take my hair out. Wash it. Braid it." → "Wash my hair", "Braid my hair". */
function carryIt() {
  let obj = '';
  return (x: string) => {
    const m = x.match(VERB_RE);
    if (!m) { obj = ''; return x; }
    if (/\s(it|them)$/i.test(x) && obj) return x.replace(/\s(it|them)$/i, ` ${obj}`);
    const rest = x.slice(m[0].length).trim().replace(/\s+(out|up|off|away|down|in|over|back)$/i, '').replace(/^(out|up|off|away|down)\s+/i, '');
    if (rest && !/^(it|them)$/i.test(rest) && rest.split(/\s+/).length <= 4) obj = rest;
    return x;
  };
}

// ── chit-chat ───────────────────────────────────────────────
const CHAT = [
  /^(?:hi|hey|hello|hiya|thanks|thank you|ty|lol|lmao|ugh|ok|okay|yes|no|yeah|nah|hmm+|um+|so|anyway|cool|nice|great|alright)[.!?]*$/i,
  /\b(?:a bunch of|a lot of|lots of|loads of|so much|so many|tons of|a few|some) (?:things|stuff|tasks|errands|work)\b.*\b(?:to do|need to do|have to do|gotta do)\b/i,
  /^(?:here'?s|this is|these are) (?:what|my|the)\b/i,
  /^i'?m (?:not ready|so |really |kind of |kinda |feeling |tired|exhausted|stressed|overwhelmed|bored|sad|happy|anxious|sleepy|hungry|sick|busy|back|here|awake|up)\b/i,
  /^(?:i feel|i'?m feeling|feeling|today (?:was|is|has been)|it'?s been|honestly|i don'?t know|idk|not sure)\b/i,
  /^(?:ugh|omg|lol|lmao|man|wow|god|bruh|sigh)\b/i,
  /^(?:today|yesterday|it|this|that|work|class|life)\s+(?:was|were|is|has been|went)\b/i,
  /^(?:what|how|why|when|where|who|can you|could you|do you|are you|is it)\b.*\?$/i,
];
/** True when a clause is just talk, not something to save. */
export function isChat(text: string) {
  const t = text.trim();
  if (CHAT.some((re) => re.test(t))) return true;
  // One or two words with no verb ("Check", "In yet") is a fragment, not a task.
  return t.split(/\s+/).length <= 2 && !VERB_RE.test(t) && !/\d/.test(t) && !/^\w+ed\b|^(fed|ate|did|got|went|took|gave|ran|swam|slept)\b/i.test(t);
}

// ── the classifier ──────────────────────────────────────────
const TASK_PREFIX = /^(?:(?:please |pls |can you |could you )?(?:add|put|create|make)(?: a)?(?: (?:task|todo|to-do|reminder))?(?: to)?|todo:?|to-?do:?|task:?|remind me to|remind me|i need to|i have to|i've got to|need to|have to|gotta|got to|must|i should|should|don'?t forget to|dont forget to|don'?t let me forget to)\s+/i;
const DONE_PREFIX = /^(?:i\s+)?(?:just\s+)?(?:finished|completed|did|done with|done|knocked out|got through|crossed off|cleaned|went to|went)\s+/i;
const SHOP_PREFIX = /^(?:(?:i |we )?(?:need to )?(?:buy|get|grab|pick up|order)|(?:we'?re |i'?m )?(?:out of|running low on|low on)|add\s+(.+?)\s+to (?:the |my )?(?:shopping|grocery|groceries) list)\s+/i;
const SOCIAL_WORDS = /\b(hang(?:ing)? ?out|meet(?:ing)? up|catch(?:ing)? up with|see(?:ing)? (?!the\b|a\b|my doctor|the doctor)[A-Z]\w+|sleepover|game night|movie night|bbq|cookout|brunch|picnic|dinner at|lunch at|visit(?:ing)? (?:my |grandma|grandpa|mom|dad|[A-Z]))/;
const ERRAND_WORDS = /\b(errands?|run(?:ning)? to|pop(?:ping)? (?:to|into)|go(?:ing)? to the (?:pharmacy|store|shop|bank|post office|supermarket|grocery store|mall|laundromat|dry cleaners?)|pick(?:ing)? up (?:my |the )?(?:prescription|package|parcel|order|dry cleaning|kids?)|drop(?:ping)? off|grocery run|post office|pharmacy)\b/i;
const EVENT_WORDS = /\b(appointment|appt|dentist|doctor|dr\.?|therapy|therapist|meeting|interview|class|lecture|party|birthday|wedding|date with|dinner with|lunch with|coffee with|drinks with|concert|flight|shift|exam|haircut|nails|lashes|work|practice|rehearsal|game|appointment)\b/i;

export interface ParseContext { today: DateKey }

export function parseClause(raw: string, ctx: ParseContext): Intent {
  const text = tidy(raw);
  const low = text.toLowerCase();
  let m: RegExpMatchArray | null;

  // "add milk and eggs to my shopping/grocery list"
  if ((m = text.match(/^(?:add|put)\s+(.+?)\s+(?:to|on)\s+(?:my |the )?(?:shopping|grocery|groceries)(?: list)?$/i))) return { k: 'shop', items: m[1].split(/,|\band\b|&/i).map((x) => cap(tidy(x))).filter(Boolean), text };

  // Journal: "journal: …", "dear diary …", "note to self: …"
  if ((m = text.match(/^(?:journal|diary|dear diary|note to self|reflection)\s*[:,-]?\s*(.+)$/i))) return { k: 'journal', body: cap(m[1]), text };

  // Water
  if (/\b(water|h2o)\b/i.test(low) && !/\bwatered\b/i.test(low) && /\b(drank|drink|drinking|had|\d|glass|glasses|cups?|bottles?|ml|oz|ounces?|liters?|litres?|l)\b/i.test(low) && !/\b(bill|plant|plants)\b/i.test(low)) {
    let amount = 1; let unit: WaterUnit = 'glass';
    if ((m = low.match(/(\d+(?:\.\d+)?)\s?(ml|millilit\w*)\b/))) { amount = Number(m[1]); unit = 'ml'; }
    else if ((m = low.match(/(\d+(?:\.\d+)?)\s?(l|liters?|litres?)\b/))) { amount = Number(m[1]) * 1000; unit = 'ml'; }
    else if ((m = low.match(/(\d+(?:\.\d+)?)\s?(oz|ounces?)\b/))) { amount = Number(m[1]); unit = 'oz'; }
    else if ((m = low.match(/\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|couple|few|half)\s+(?:of\s+)?(?:a\s+)?(glass|glasses|cups?|bottles?|mugs?)\b/))) amount = toNum(m[1]) * (/bottle/.test(m[2]) ? 2 : 1);
    else if ((m = low.match(/\bwater\s*(?:x|×)\s*(\d+)\b/))) amount = Number(m[1]);
    return { k: 'water', amount, unit, text };
  }

  // Medication
  if (/\b(took|take|taken|had|swallowed)\b.*\b(meds?|medication|medicine|pills?|vitamins?|dose|tablets?)\b/i.test(low) || /^(meds?|pills?) (done|taken)$/i.test(low)) return { k: 'meds', text };
  if ((m = text.match(/^(?:i\s+)?(?:took|take|taken)\s+(?:my\s+)?(.+)$/i)) && !/\b(nap|shower|bath|walk|break|test|exam|class|photo|picture|bus|train|uber|out)\b/i.test(m[1])) return { k: 'meds', query: tidy(m[1]), text };

  // Plants
  if ((m = text.match(/^(?:i\s+)?(?:just\s+)?watered\s+(?:the\s+|my\s+)?(.+)$/i))) return { k: 'plant', query: tidy(m[1]), text };

  // Money
  const money = takeMoney(text);
  if (/\b(got paid|paycheck|pay ?check|payday|earned|income|made \$|got \$|received)\b/i.test(low) && (money.amount != null || /got paid|paycheck/i.test(low))) {
    const d = takeDate(money.rest, ctx.today);
    return { k: 'income', amount: money.amount, note: cap(tidy(d.rest.replace(/\b(i |just )?(got paid|earned|received|made|got)\b/gi, ' ').replace(/^(from|for)\s+/i, ''))) || 'Income', date: d.date && d.date <= ctx.today ? d.date : ctx.today, text };
  }
  if (money.amount != null || /^(?:i\s+)?(?:spent|paid)\b/i.test(low)) {
    if (!(TASK_PREFIX.test(text) && !/\b(spent|paid)\b/i.test(low))) {
      const d = takeDate(money.rest, ctx.today);
      const note = cap(tidy(d.rest.replace(/^(?:i\s+)?(?:just\s+)?(?:spent|paid|bought|was)\s*/i, '').replace(/^(on|for|at)\s+/i, '').replace(/\b(on|for)\s*$/i, '')));
      const when = d.date && d.date <= ctx.today ? d.date : /\byesterday\b/i.test(low) ? addDays(ctx.today, -1) : ctx.today;
      return { k: 'expense', amount: money.amount, note: note.replace(/\byesterday\b/i, '').trim() || 'Purchase', category: spendCategory(text), date: when, text };
    }
  }

  // Reschedule: "move the essay to friday", "push laundry to tomorrow"
  if ((m = text.match(/^(?:please\s+)?(?:move|push|reschedule|postpone|bump)\s+(.+?)\s+(?:to|until|till)\s+(.+)$/i))) {
    const d = takeDate(m[2], ctx.today);
    if (d.date) return { k: 'move', query: tidy(m[1].replace(/^(the|my)\s+/i, '')), to: d.date, text };
  }

  // Food: "ate a bagel for breakfast", "lunch: salad"
  if ((m = text.match(/^(breakfast|lunch|dinner|snack)\s*[:\-–]\s*(.+)$/i))) return { k: 'food', what: cap(tidy(m[2])), meal: m[1].toLowerCase() as Meal, text };
  if ((m = text.match(/^(?:i\s+)?(?:just\s+)?(?:ate|had|eaten|eating)\s+(.+?)\s+for\s+(breakfast|lunch|dinner|a snack|snack)\b/i))) return { k: 'food', what: cap(tidy(m[1].replace(/^(a|an|some)\s+/i, ''))), meal: m[2].replace('a ', '').toLowerCase() as Meal, text };

  // Media
  if ((m = text.match(/^(?:i\s+)?(?:just\s+)?(?:watched|finished watching|saw)\s+(.+)$/i)) && !EVENT_WORDS.test(m[1])) return { k: 'watched', title: cap(tidy(m[1].replace(/\b(last night|today|yesterday)\b/i, ''))), text };
  if ((m = text.match(/^(?:i\s+)?(?:just\s+)?(finished reading|started reading|i'm reading|im reading|reading|finished the book)\s+(.+)$/i))) return { k: 'reading', title: cap(tidy(m[2])), finished: /finished/i.test(m[1]), text };

  // Shopping list
  if ((m = text.match(SHOP_PREFIX))) {
    const body = m[1] ?? text.slice(m[0].length);
    const items = body.split(/\s*,\s*|\s+and\s+|\s*&\s*/i).map((x) => cap(tidy(x.replace(/^(some|a|an|more)\s+/i, '').replace(/\s+(from|at) .+$/i, '')))).filter(Boolean);
    const when = takeDate(body, ctx.today); const tm = takeTime(when.rest);
    if (items.length && !when.date && tm.time) {
      // "pick up milk at 3pm": that's a trip out, not just a list item.
      const title = cap(tidy(`${m[0].trim().replace(/^(?:i |we )?(?:need to )?/i, '')} ${tm.rest}`.replace(/\s+(at|on|by)$/i, '')));
      return { k: 'event', title, date: ctx.today, time: tm.time, kind: /\bwith\b/i.test(body) ? 'social' : 'errand', text };
    }
    if (items.length && !when.date) return { k: 'shop', items, text };
  }

  // Done: "finished the essay", "did laundry", "essay done"
  if ((m = text.match(DONE_PREFIX)) && !TASK_PREFIX.test(text)) return { k: 'done', query: tidy(text.slice(m[0].length).replace(/^(the|my|a)\s+/i, '').replace(/\b(today|just now|already)\b/i, '')), text };
  if ((m = text.match(/^(.+?)\s+(?:is |are )?(?:done|finished|complete|completed|✓|✔️?)$/i))) return { k: 'done', query: tidy(m[1].replace(/^(the|my)\s+/i, '')), text };

  if (isChat(text)) return { k: 'chat', text };

  // Events & tasks share date/time extraction.
  const hadPrefix = TASK_PREFIX.test(text);
  const remind = /^(?:please\s+)?remind me|don'?t (?:let me )?forget/i.test(text);
  const stripped = text.replace(TASK_PREFIX, '');
  const d = takeDate(stripped, ctx.today);
  const rg = takeRange(d.rest);
  const t = rg.time ? { time: rg.time, rest: rg.rest } : takeTime(d.rest);
  const time = t.time ?? (d.tonight ? '20:00' : undefined);
  const title = cap(tidy(t.rest.replace(/^(to|that i need to|that i have to)\s+/i, '').replace(/\s+(at|on|by|for)$/i, '')));

  const haveIt = /^(?:i have|i've got|ive got|i got|there'?s|i'?m going to|going to)\s+(?:a |an |my |the )?/i.test(text);
  const outing = SOCIAL_WORDS.test(text) || ERRAND_WORDS.test(low);
  if ((EVENT_WORDS.test(low) || outing) && (d.date || time || haveIt) && !/^(?:email|call|text|reply|book|schedule|make|cancel|reschedule|confirm|find)\b/i.test(title)) {
    if (/\bwork\b/i.test(low) && !/\b(work on|homework)\b/i.test(low) && title.replace(/^(i have |i've got |ive got )/i, '').trim().toLowerCase() !== 'work' && !haveIt && !rg.time) { /* "work on x" etc: fall through */ } else {
    const kind = /\b(dentist|doctor|dr\.?|therapy|therapist|appointment|appt|haircut|nails|lashes)\b/i.test(low) ? 'appointment' : /\b(class|lecture|exam)\b/i.test(low) ? 'class' : /\b(meeting|interview|shift)\b/i.test(low) ? 'work' : ERRAND_WORDS.test(low) ? 'errand' : SOCIAL_WORDS.test(text) || /\b(with|party|birthday|wedding|drinks|friends?)\b/i.test(low) ? 'social' : 'event';
    return { k: 'event', title: title.replace(/^(i have |i've got |ive got |i got |there'?s |i'?m going to |going to )(an? |my |the )?/i, '').replace(/^./, (c) => c.toUpperCase()), date: d.date ?? (haveIt && !time ? undefined : ctx.today), time, endTime: rg.endTime, ambiguous: rg.ambiguous, kind: /\b(work|shift)\b/i.test(low) && kind === 'event' ? 'work' : kind, text };
    }
  }
  if (hadPrefix || d.date || time) {
    const homework = /\b(essay|homework|hw|problem set|pset|assignment|paper|lab report|study for|readings?)\b/i.test(low);
    return { k: 'task', title: title || cap(text), due: d.date ?? (time ? ctx.today : undefined), time, remind, homework, text };
  }

  // Bare verb phrases ("call mom", "email landlord") are tasks without a date.
  if (VERB_RE.test(low) || /^(my|the)\s+\w+\s+(?:needs?|has) to\b/i.test(low))
    return { k: 'task', title: cap(text), remind: false, homework: /\b(essay|homework|assignment|paper|study)\b/i.test(low), text };

  return { k: 'inbox', body: cap(text), text };
}

export function parseMessage(message: string, ctx: ParseContext): Intent[] {
  return splitClauses(message).map((c) => parseClause(c, ctx));
}

// ── fuzzy matching against the user's own things ───────────
const STOP = new Set(['the', 'a', 'an', 'my', 'to', 'of', 'for', 'and', 'with', 'on', 'in', 'at', 'up', 'do', 'did']);
const words = (x: string) => x.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, ''));

/** 0–1 overlap score between a spoken query and an item title. */
export function matchScore(query: string, title: string): number {
  const q = words(query), t = words(title);
  if (!q.length || !t.length) return 0;
  if (query.trim().toLowerCase() === title.trim().toLowerCase()) return 1;
  const hits = q.filter((w) => t.some((x) => x === w || (w.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
  return (hits / q.length) * (0.7 + 0.3 * Math.min(1, hits / t.length));
}

export function bestMatches<T>(query: string, items: T[], title: (x: T) => string, min = 0.5): T[] {
  const scored = items.map((x) => ({ x, s: matchScore(query, title(x)) })).filter((r) => r.s >= min).sort((a, b) => b.s - a.s);
  if (!scored.length) return [];
  const top = scored[0].s;
  return scored.filter((r) => r.s >= top - 0.01).map((r) => r.x);
}

// ── deterministic task breakdown (no AI) ───────────────────
const BREAKDOWNS: [RegExp, string[]][] = [
  [/\b(essay|paper|report|write|writing)\b/i, ['Open the doc and write the title', 'Dump bullet-point ideas (5 min)', 'Write a messy first paragraph', 'Draft the middle', 'Write the ending', 'Read it once and fix obvious stuff', 'Submit or send']],
  [/\b(clean|tidy|declutter)\b/i, ['Put on music or a timer for 10 min', 'Trash and recycling only', 'Dishes or cups only', 'Clothes into one pile', 'Wipe one surface', 'Stop or do one more round']],
  [/\b(laundry|wash clothes)\b/i, ['Gather clothes into the basket', 'Start the washer', 'Set a timer to move it', 'Move to dryer or hang', 'Fold just the tops', 'Put it all away']],
  [/\b(email|reply|respond|message)\b/i, ['Open the thread', 'Write one rough sentence', 'Add the one detail they need', 'Hit send (good enough is good)']],
  [/\b(study|exam|test|quiz)\b/i, ['Pick one topic', 'Skim notes for 10 min', 'Do 3 practice questions', 'Write down what you got wrong', 'Short break', 'One more topic']],
  [/\b(apply|application|job)\b/i, ['Open the posting', 'Update resume for this one', 'Fill in the form fields', 'Cover letter or short note', 'Submit and log it']],
  [/\b(call|phone|appointment|book)\b/i, ['Find the number or link', 'Write what you need to say in one line', 'Make the call or booking', 'Put the date in your calendar']],
  [/\b(pack|move|trip)\b/i, ['Make a quick list', 'Clothes', 'Toiletries & meds', 'Chargers & documents', 'Final walk-through']],
];
export function breakdown(title: string): string[] {
  return BREAKDOWNS.find(([re]) => re.test(title))?.[1] ?? ['Get everything you need in one place', 'Do the smallest first step (5 min)', 'Do the next chunk', 'Wrap up and tick it off'];
}
