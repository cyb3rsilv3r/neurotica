// ─────────────────────────────────────────────────────────────
// The assistant's voice: a library of prewritten lines with several
// variations each, so it doesn't sound like a robot. Lines are picked
// by situation, time of day and the chosen tone, avoiding ones used
// recently. No AI: just a big phrasebook.
// ─────────────────────────────────────────────────────────────
import { getState } from '../store/store';

export type Tone = 'calm' | 'cheerful' | 'hype';
const recent: string[] = [];

/** Pick one of several phrasings, avoiding the last few used. */
export function pick(options: string[]): string {
  const fresh = options.filter((o) => !recent.includes(o));
  const pool = fresh.length ? fresh : options;
  const o = pool[Math.floor(Math.random() * pool.length)];
  recent.push(o); if (recent.length > 24) recent.shift();
  return o;
}

export const tone = (): Tone => (getState().settings as { assistTone?: Tone }).assistTone ?? 'cheerful';
const name = () => getState().settings.name?.trim();
const n = (pre = ' ') => (name() ? `${pre}${name()}` : '');

type Lines = Record<Tone, string[]>;
const L: Record<string, Lines> = {
  saved: {
    calm: ['Saved.', 'Done.', 'Filed.', 'Got it.'],
    cheerful: ['Done!', 'All filed ✨', 'Got it, sorted.', 'On it. Saved!', 'Noted and filed.'],
    hype: ['Boom, filed! 🎉', 'Look at you getting organised!', 'Saved! We love a productive queen.', 'Done and DONE ✨'],
  },
  doneStep: {
    calm: ['Nice. Next one.', 'Done. Moving on.', 'Good. Next.'],
    cheerful: ['Nice one! Next up:', 'Ticked off ✓ Next:', 'Love that. Here’s the next bit:', 'You’re doing it! Next:'],
    hype: ['YES. Next!', 'Unstoppable. Next:', 'Look at you go! Next:', 'That’s how it’s done! Next:'],
  },
  stuck: {
    calm: ['That’s okay. Let’s make it smaller.', 'No problem. Here are smaller steps.'],
    cheerful: ['Totally fine, that happens. Let’s shrink it:', 'No stress! Smaller pieces:', 'Okay, tiny steps then:'],
    hype: ['Stuck is just a speed bump. Tiny steps:', 'We go around it! Smaller pieces:'],
  },
  finished: {
    calm: ['All done. Well done.', 'Finished.'],
    cheerful: ['All done! You actually did it 🎉', 'Finished! That’s a whole thing off your plate.', 'Done and dusted ✨'],
    hype: ['YOU DID IT 🎉🎉', 'Finished! Main character energy.', 'Whole thing done. Iconic.'],
  },
  overwhelmed: {
    calm: ['Okay. Let’s make today smaller.', 'Let’s just find one thing.'],
    cheerful: ['Okay, deep breath. We’re going to make today smaller together.', 'That’s a lot. Let’s shrink it down to one thing.', 'I’ve got you. One thing at a time.'],
    hype: ['Okay, we’re not doing everything. We’re doing ONE thing. Let’s pick it.'],
  },
};

export function say(kind: keyof typeof L): string { return pick(L[kind][tone()]); }

/** Greeting that knows the time of day. */
export function hello(): string {
  const h = new Date().getHours();
  const part = h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night';
  const t = tone();
  if (part === 'night') return pick([`Up late${n(', ')}? I’m here.`, `Hey${n()}. Still going?`]);
  return t === 'calm' ? pick([`Good ${part}${n(', ')}.`, `Hi${n()}.`])
    : t === 'hype' ? pick([`Good ${part}${n(', ')}! Let’s get it 💪`, `Heyyy${n()}! Ready to run the day?`])
    : pick([`Good ${part}${n(', ')}! ☀️`, `Hi${n()}! What’s on your mind?`, `Hey${n()}! How can I help?`]);
}
