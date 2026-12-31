// The Neurotica manual. Short topics the assistant can answer from ("how do I
// move a task?") and browse ("manual"). Each topic can also be the one-time
// tip shown the first time you open that tool (tipFor).
import type { CategoryId, Route } from '../core/types';

export interface Topic {
  id: string;
  section: string;
  title: string;
  /** Words people actually use when asking. Matching is on these plus the title. */
  words: string;
  body: string;
  go?: { label: string; route: Route };
  /** Tracker id whose first visit shows `tip`. */
  tipFor?: string;
  tip?: string;
}

const T = (_v: 'tracker', cat: CategoryId, tracker: string): Route => ({ view: 'tracker', cat, tracker });

export const MANUAL: Topic[] = [
  // Getting around
  { id: 'room', section: 'Getting around', title: 'The bedroom', words: 'home room bedroom objects tap where find swipe',
    body: 'Every object in the room opens one area: calendar for planning, the safe for money, mirror for beauty and hygiene, and so on. Swipe sideways to see the whole room. Numbers on objects mean something is waiting.' },
  { id: 'tour', section: 'Getting around', title: 'The guided tour', words: 'tour tutorial show me around walkthrough guide start where is everything',
    body: 'A short walk around the room with an on-screen pointer. Replay it from Settings (the gear, bottom left of the room) → Take the tour again.' },
  { id: 'settings', section: 'Getting around', title: 'Where settings are', words: 'settings gear preferences options',
    body: 'Tap the gear in the bottom-left corner of the room. Settings are also in the phone.', go: { label: 'Open Settings', route: T('tracker', 'phone', 'settings') } },
  { id: 'home', section: 'Getting around', title: 'Getting back to the room', words: 'home house button back return bedroom lost',
    body: 'The little house in the top-right corner takes you straight back to the bedroom from anywhere. The back arrow goes one step back. Neither one loses what you were typing in an open form.' },
  { id: 'sections', section: 'Getting around', title: 'Icons inside an area', words: 'icons tabs more section switch tools',
    body: 'Each area has a row of icons along the top. Tap one to open that tool; the glowing one is where you are. If there are more than five, the rest are under “More”.' },
  { id: 'modules', section: 'Getting around', title: 'Turning features on and off', words: 'module modules feature switched off turn on hide hidden missing disable enable',
    body: 'Features you don’t use can be switched off so they stay out of your way. Switching one off never deletes anything. Turn them back on in Phone → Settings → How neurotic are we?, or tap “+ …” where you see it inside an area.',
    go: { label: 'Open feature settings', route: T('tracker', 'phone', 'personalize') } },
  { id: 'labels', section: 'Getting around', title: 'Showing names on objects', words: 'labels names tags objects what is appearance',
    body: 'Phone → Settings → Appearance → show room labels puts a little name under every object.', go: { label: 'Open Appearance', route: T('tracker', 'phone', 'appearance') } },
  { id: 'wallpaper', section: 'Getting around', title: 'Your own room wallpaper', words: 'wallpaper background photo picture panorama panoramic wall change room',
    body: 'Phone → Settings → Appearance → Room wallpaper. Pick a photo from your device (a panorama fits best), slide it up or down, and soften it so things stand out. It stays on this device.', go: { label: 'Open Appearance', route: T('tracker', 'phone', 'appearance') } },

  // Planner
  { id: 'add-task', section: 'Planner', title: 'Adding a task', words: 'add task todo new create quick type date time priority',
    body: 'In the planner, type into the box at the top, e.g. “call vet fri 3pm !! ~15m”. Dates and times are understood. !! means high priority, ~20m is how long it takes, #errands files it in a section. Or just tell the assistant.',
    tipFor: 'todos', tip: 'Type naturally: “dentist tue 2pm ~1h”. Dates, times and lengths are understood.' },
  { id: 'move-task', section: 'Planner', title: 'Scheduling and moving tasks', words: 'move drag drop schedule reschedule timeline time slot long press',
    body: 'Long-press a task (or drag it with a mouse) and drop it on a time in the Timeline. Drag a block (its wax on the candle, or its label) up or down to move it, or drag the wax’s top or bottom edge to make it longer or shorter. Drop it back on the Inbox drawer to unschedule it.' },
  { id: 'checkin-prompts', section: 'Assistant', title: 'Check-ins (“how’s it going?”)', words: 'check in checkin how is it going accountability every minutes interval nag',
    body: 'Turn on check-ins in Settings → Your assistant. Pick how often for each kind of activity (cleaning every 5 min, work every 2 hours, social plans never). Tap On track, Finished, Haven’t started, Got distracted, I’m stuck, Need more time, Break or Reschedule. They never add strikes. They only appear while Neurotica is open.', go: { label: 'Assistant settings', route: T('tracker', 'phone', 'assistant') } },
  { id: 'reflections', section: 'Assistant', title: 'Reflections (notes by chatting)', words: 'reflect reflection how was it notes remember dinner outing memory interview',
    body: 'After plans end, I can ask how they went and save your answers, in your words, as that item’s notes. Say “reflect on dinner with Zara” any time. You can edit the note before it saves, add a photo, and turn reflections off for some kinds of plans.' },
  { id: 'actual', section: 'Planner', title: 'What I did (planned vs actual)', words: 'actual planned did really happened start stop track time log gap estimate',
    body: 'Tap ▶ Start on the Now card, or log what you’re doing in Planner → What I did. Your plan stays as it was. Fill gaps later, log breaks and interruptions, and after a couple of weeks I’ll tell you how your estimates compare.', go: { label: 'Open What I did', route: T('tracker', 'planning', 'actual') } },
  { id: 'goals', section: 'Goals', title: 'Goals', words: 'goal goals target aim want to achieve milestone progress',
    body: 'Tell the assistant “I want to…” and it sets the goal up with you. Goals can count progress automatically from books, savings, workouts, water, journal and more, so you never log twice. Finished goals go to your trophy case.', go: { label: 'Open goals', route: T('tracker', 'planning', 'goals') } },
  { id: 'chores', section: 'Planner', title: 'Chores', words: 'chores cleaning clean laundry sheets dishes trash bin wash vacuum household tidy session',
    body: 'Tap the bin by the fridge. Add chores (or pick from ideas), say how often: on set days, every so often from when you last did it, after some uses, or as needed. Tick them anywhere (the timeline, Kill Time, a routine, or tell me “I washed my sheets 3 days ago”) and the next date works itself out. “Help me clean for 20 minutes” builds a session that fits your time and energy.', go: { label: 'Open chores', route: T('tracker', 'chores', 'chores') } },
  { id: 'trophies', section: 'Goals', title: 'Trophy case', words: 'trophy trophies achievement medal badge proud celebrate',
    body: 'Trophies are earned, not given: every finished goal earns one, with what you did, when you finished and how long it took. Tap “I did it! 🏆” on a goal, or tell me “I finished a goal”.', go: { label: 'Open trophy case', route: T('tracker', 'planning', 'trophies') } },
  { id: 'periods', section: 'Goals', title: 'Monthly & yearly planning, recaps', words: 'month monthly year yearly reset recap review new year resolutions check in check-in motto slogan start finish strive letter',
    body: 'Planner → This month / This year: intentions, priorities, a letter to future you, and a recap with your stats and a reflection. Say “monthly recap”, or “new year check-in” to set your motto and what to start, finish and strive for, by chatting.', go: { label: 'This month', route: T('tracker', 'planning', 'month') } },
  { id: 'bingo', section: 'Goals', title: 'Bingo cards', words: 'bingo card squares challenge',
    body: 'Make a 3×3, 4×4 or 5×5 card. Link squares to goals and they tick themselves.', go: { label: 'Open bingo', route: T('tracker', 'planning', 'bingo') } },
  { id: 'archive', section: 'Memories', title: 'Life archive', words: 'archive memories diary past what did i do last scrapbook search',
    body: 'Bookshelf → Life archive: plans, reflections, photos, journal, reviews, outfits and trophies by day, week, month or year. Search words or people.', go: { label: 'Open the archive', route: T('tracker', 'bookshelf', 'archive') } },
  { id: 'testnotes', section: 'Settings', title: 'Notepad for test notes', words: 'bug feedback test notes notepad report issue idea flaw edit',
    body: 'Tap the red notepad button (bottom left, on every screen) to jot down a flaw or edit. It remembers the page you were on, keeps a draft if you close it, and has “Save & add another”. Or tell the assistant “note: …” or “bug: …”. Settings → Test notes shows them all and exports them for Claude. Turn the button off there too.', go: { label: 'Open test notes', route: T('tracker', 'phone', 'feedback') } },
  { id: 'assistant-say', section: 'Assistant', title: 'Things you can say to the assistant', words: 'assistant say commands what can you do talk voice help me',
    body: 'Try: “I just woke up” (morning check-in) · “what’s left today?” · “I have 45 minutes free” · “help me plan tomorrow” · “I’m overwhelmed” · “help me do laundry” · “set up my budget / skincare / plants / meds” · “I have a dentist appointment” (it asks the rest) · “spent $35 on groceries” · “I need to buy toothpaste” · “micromanage me” / “back off” · “leave me alone for an hour” · “set me up” · “undo”.' },
  { id: 'guided', section: 'Assistant', title: 'Do it with me (step by step)', words: 'guided body double step by step walk me through stuck laundry clean help me do',
    body: 'Pick a task and I show one step at a time. Done moves on. I’m stuck makes the step smaller or gives you a 2-minute start. There’s a timer, breaks, skip, and “remind me later”. Leave any time and your progress is kept. Make your own sequences in Alarm clock → Do it with me.', go: { label: 'Open Do it with me', route: T('tracker', 'routines', 'guided') } },
  { id: 'assist-levels', section: 'Assistant', title: 'How involved the assistant is', words: 'level involved micromanage independent gentle hands on quiet pause leave me alone',
    body: 'Five levels: Independent, Gentle, Involved, Hands-on, Micromanage me. Set one for everything or different ones per area (say, 5 for chores and 2 for money). Pause it or set quiet hours without changing your settings.', go: { label: 'Assistant settings', route: T('tracker', 'phone', 'assistant') } },
  { id: 'garden', section: 'Habits', title: 'Fruits of your labour', words: 'fruit fruits garden window plant grow harvest pick labour labor habit reward',
    body: 'Every habit is a plant in your bedroom window. Each check-in grows it: sprout, leafy, flowers, then fruit. Tap the window to pick ripe fruit into your basket and choose what each habit grows. Missed days pause growth; nothing dies.', go: { label: 'Open the window garden', route: T('tracker', 'plant', 'garden') } },
  { id: 'social', section: 'Planner', title: 'Free-time link (social calendar)', words: 'social share free available availability friends link hang out meet when free',
    body: 'Make a link that shows friends only WHEN you’re free: no titles, places or notes. They don’t need the app. They can ask for a time, and it lands in your inbox. Turn a link off any time. Needs you to be signed in.', go: { label: 'Open free-time link', route: T('tracker', 'planning', 'social') } },
  { id: 'weekly', section: 'Planner', title: 'Weekly reset', words: 'week weekly reset sunday plan week ahead priorities',
    body: 'Once a week, look at the days ahead, give inbox tasks a day with one tap, and pick three things that matter. It nudges you on the last day of the week.', go: { label: 'Open weekly reset', route: T('tracker', 'planning', 'weekly') } },
  { id: 'breakdown', section: 'Planner', title: 'Breaking a task into steps', words: 'break down steps subtasks big task overwhelming start',
    body: 'Open a task and tap “Break it down”. Pick suggested small steps or write your own. The next open step shows in the Now card on your home screen.' },
  { id: 'leave', section: 'Planner', title: 'Leave-by times', words: 'leave travel late appointment on time',
    body: 'Give an appointment a travel time. You get “leave in 10 minutes” and “time to leave” reminders, and the agenda shows when to leave.' },
  { id: 'reality', section: 'Planner', title: 'Reality check', words: 'too much overplanned overplan free time reality check',
    body: 'If you plan more task time than the free time left in a day, the timeline tells you, so you can move something before the day goes wrong.' },
  { id: 'timeline', section: 'Planner', title: 'The timeline', words: 'timeline candle clock wax burn flame bubbles line day',
    body: 'Your day is a candle. Scheduled time is coloured wax, free time is ivory, and each layer’s height is how long it takes. The candle burns down with the real clock, whether or not you’ve finished things, and a new one is lit at midnight. Past days are burned out, future days are unlit. Tap the Inbox button to pull out the drawer of unscheduled tasks.',
    tipFor: 'timeline', tip: 'Long-press an Inbox task and drop it onto a time to schedule it.' },
  { id: 'views', section: 'Planner', title: 'Inbox, Agenda and Timeline', words: 'inbox agenda timeline views swipe switch',
    body: 'Inbox holds everything, sorted into sections. Agenda shows what’s due day by day. Timeline shows today hour by hour. Swipe left or right, or use the buttons at the bottom.' },
  { id: 'complete', section: 'Planner', title: 'Ticking things off', words: 'done complete check tick finish undo once everywhere twice',
    body: 'Tap the circle next to anything to mark it done. It counts everywhere at once: timeline, check-ins, habits and the tracker it came from. You never tick the same thing twice. Tap again (or say “undo”) to take it back.' },

  // Routines & habits
  { id: 'routines', section: 'Routines & habits', title: 'Routines', words: 'routine routines steps morning night evening start run',
    body: 'A routine is a list of steps you do in order. Tap Start to go through it step by step, or mark the whole thing done. Routines with a time show on your timeline.',
    go: { label: 'Open Routines', route: T('tracker', 'routines', 'routines') }, tipFor: 'routines', tip: 'Tap Start to go through a routine one step at a time.' },
  { id: 'habits', section: 'Routines & habits', title: 'Habits', words: 'habit habits streak daily weekly',
    body: 'Habits are small repeating things. Tick today’s circle when you do it. Hygiene activities from the mirror are habits too, so they show here as well.', go: { label: 'Open Habits', route: T('tracker', 'routines', 'habits') } },
  { id: 'checkins', section: 'Routines & habits', title: 'Morning and night check-ins', words: 'check in checkin morning night plan review journal',
    body: 'In the morning, plan your day and pick what matters. At night, tick off what got done and write a line. Open the assistant and tap Morning or Night check-in, or use the alarm clock.' },
  { id: 'alarms', section: 'Routines & habits', title: 'Alarms and reminders', words: 'alarm alarms reminder remind notification ring notify',
    body: 'Most things have a Reminder or Alarm option when you edit them. When it rings you answer “Yes, I did it” or “No, I didn’t”, and it asks again later if you didn’t. Reminders currently need the app open; reminders while it’s closed are coming.' },

  // Money
  { id: 'budget', section: 'Money', title: 'Budget and expenses', words: 'safe wallet budget expense expenses spending spend money log category limit',
    body: 'Set weekly or monthly limits per category in Budget, then log money in and out in Expenses. Safe to spend shows what’s left after bills and a buffer.', go: { label: 'Open Budget', route: T('tracker', 'wallet', 'budget') } },
  { id: 'savings', section: 'Money', title: 'Savings and goals', words: 'savings save saving goal goals cash digital deposit withdraw transfer piggy',
    body: 'Savings keeps cash and digital money separately. Add, take out, or move money between them. Goals are a label on money you already saved, so putting money in a goal never counts it twice. Saving “from spending money” lowers safe-to-spend but isn’t spending.',
    go: { label: 'Open Savings', route: T('tracker', 'wallet', 'savings') }, tipFor: 'savings', tip: 'Goals don’t hold extra money: they’re a label on part of your savings, so nothing is counted twice.' },
  { id: 'wishlist', section: 'Money', title: 'Wishlist', words: 'wishlist wish want buy later someday',
    body: 'Little things you want but can’t get right now. If one turns into something you’re actively saving for, tap 🐖 Save to make it a savings goal.', go: { label: 'Open Wishlist', route: T('tracker', 'shopping', 'wishlist') } },
  { id: 'bills', section: 'Money', title: 'Bills and subscriptions', words: 'bill bills subscription subscriptions rent pay due trial',
    body: 'Add recurring bills and subscriptions with their due dates. They show on the day they’re due, and you can record partial payments.', go: { label: 'Open Bills', route: T('tracker', 'wallet', 'bills') } },
  { id: 'shopping', section: 'Money', title: 'Shopping list', words: 'shopping list groceries buy items',
    body: 'One shared shopping list, reachable from the shopping bag and the safe. Low products and pet supplies can be sent here with one tap.', go: { label: 'Open Shopping', route: T('tracker', 'shopping', 'shopping') } },

  // Beauty & health
  { id: 'products', section: 'Beauty & health', title: 'Skincare products', words: 'product products skincare inventory expiry expire low empty stock shelf',
    body: 'Catalogue what’s on your shelf with brand, category, photo and dates. Mark it stocked, running low or empty; low ones can go straight to your shopping list. Products show up when you build skincare routines.',
    go: { label: 'Open Products', route: T('tracker', 'mirror', 'products') }, tipFor: 'products', tip: 'Add your products first; then you can pick them straight into your routines.' },
  { id: 'skincare', section: 'Beauty & health', title: 'Skincare routines', words: 'skincare routine morning evening exfoliate mask special days',
    body: 'Make as many routines as you like: morning, evening, or special ones on certain days (like exfoliating on Tuesdays and Fridays). Add products from your inventory in the order you apply them.', go: { label: 'Open Skincare', route: T('tracker', 'mirror', 'skincare') } },
  { id: 'hygiene', section: 'Beauty & health', title: 'Daily hygiene', words: 'hygiene teeth brush floss shower deodorant moisturise',
    body: 'Quick-add the basics or your own, each with its own schedule and reminder. They count as habits and show on your timeline.', go: { label: 'Open Hygiene', route: T('tracker', 'mirror', 'hygiene') }, tipFor: 'hygiene', tip: 'Tap a quick-add button to set up the basics in one go.' },
  { id: 'skindiary', section: 'Beauty & health', title: 'Skin diary', words: 'skin diary photo photos progress compare breakout dryness',
    body: 'Add dated photos and notes about breakouts, dryness and so on. Pick a weekly photo day for a reminder. Tap Compare and pick two photos to see them side by side. Photos stay private.', go: { label: 'Open Skin diary', route: T('tracker', 'mirror', 'skinphotos') }, tipFor: 'skinphotos', tip: 'Same light, same angle each week makes changes easier to see.' },
  { id: 'meds', section: 'Beauty & health', title: 'Medication', words: 'medication meds pills dose doses pillbox',
    body: 'Add each medication with its schedule. Tick doses off in the pillbox, the timeline, or a routine step linked to it; it’s logged once either way. Neurotica never suggests doses.', go: { label: 'Open Medication', route: T('tracker', 'pillbox', 'meds') } },
  { id: 'water-food', section: 'Beauty & health', title: 'Water and food', words: 'water hydration drink food meal meals snack eat log',
    body: 'Tap to add glasses of water. The food log is just what you ate and when, with an optional photo and notes. No counting.', go: { label: 'Open the water bottle', route: T('tracker', 'water', 'water') } },

  // Other
  { id: 'pets', section: 'Home & life', title: 'Pet care', words: 'pet pets dog cat feed walk vet',
    body: 'Add your pet and you get starter care jobs. Tell the assistant “fed Luna” or “walked the dog” and it ticks off the right one.', go: { label: 'Open Pet care', route: T('tracker', 'pets', 'pets') } },
  { id: 'plants', section: 'Home & life', title: 'Plants', words: 'plant plants water watering',
    body: 'Add plants with how often they need water. Say “watered the monstera” to log it.', go: { label: 'Open Plants', route: T('tracker', 'plant', 'plants') } },

  // Assistant & data
  { id: 'assistant', section: 'The assistant', title: 'What the assistant can do', words: 'assistant chat talk say tell commands what can you do',
    body: 'Just tell it what you did or need to do: “drank 2 glasses”, “dentist tuesday 3pm”, “took my meds”. It saves things and shows a receipt you can undo. It also runs check-ins, brain dumps and “where do I start?”. It works offline and nothing leaves your device.' },
  { id: 'undo', section: 'The assistant', title: 'Undoing a change', words: 'undo mistake wrong take back oops',
    body: 'Say “undo”, or tap Undo on the receipt. In the planner, most changes show a toast with an Undo button.' },
  { id: 'sync', section: 'Your data', title: 'Accounts and sync', words: 'account sign in login sync cloud devices backup lose data',
    body: 'Sign in under Phone → Settings → Account & sync to keep your planner, routines and habits on all your devices. Some newer areas (savings, products, pets, skin diary) are on this device only for now.',
    go: { label: 'Open Account & sync', route: T('tracker', 'phone', 'account') } },
  { id: 'calendars', section: 'Your data', title: 'Google and iPhone calendars', words: 'google calendar iphone apple ical icloud outlook sync calendar link subscribe import export',
    body: 'Phone → Settings → Calendar links. “Get my calendar link” puts your Neurotica plans into Google or iPhone Calendar. Paste a Google or iCloud calendar address to see those events on your timeline as fixed blocks. Both need you to be signed in.',
    go: { label: 'Open Calendar links', route: T('tracker', 'phone', 'calendars') } },
  { id: 'offline', section: 'Your data', title: 'Using it offline', words: 'offline internet no connection wifi',
    body: 'Neurotica works offline once it’s loaded. Everything saves on your device first and syncs when you’re back online.' },
  { id: 'privacy', section: 'Your data', title: 'Privacy', words: 'private privacy photos secure who can see',
    body: 'Your data is private to your account. Photos stay on your device, and when you sign in they go to storage only you can open. The assistant doesn’t use AI or send anything anywhere.' },
];

const norm = (t: string) => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ');
const STOP = new Set('how do i to the a an my in on of is are am was it can where what does whats with for and or you me get make use set up'.split(' '));

/** Does this read like a question about the app (not something to log)? */
export const isHowQuestion = (text: string) => { const t = text.trim(); return /^(how (do|can|does|to)|where (is|are|do|can|did)|what (is|does|are)|whats a|can i|is there a|why (is|does|cant|can’t|can't))\b/i.test(t) || (/\?\s*$/.test(t) && /\b(how|where)\b/i.test(t)); };

/** Best matching topics, best first. */
export function searchManual(text: string, n = 2): Topic[] {
  const q = norm(text).split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
  if (!q.length) return [];
  const scored = MANUAL.map((t) => {
    const hay = new Set(norm(`${t.title} ${t.words}`).split(/\s+/));
    let sc = 0;
    for (const w of q) if (hay.has(w)) sc += 2; else if ([...hay].some((h) => h.length > 3 && (h.startsWith(w) || w.startsWith(h)))) sc += 1;
    return { t, sc };
  }).filter((x) => x.sc >= 2).sort((a, b) => b.sc - a.sc);
  return scored.slice(0, n).map((x) => x.t);
}

export const tipFor = (tracker: string) => MANUAL.find((t) => t.tipFor === tracker);
export const SECTIONS = [...new Set(MANUAL.map((t) => t.section))];
