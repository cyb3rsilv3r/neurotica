// Ready-made "do it with me" sequences. Each step can have even smaller
// steps for when you're stuck. Users can copy and edit any of these.
import type { GuidedTemplate } from '../../core/types';

export const TEMPLATES: GuidedTemplate[] = [
  { id: 'g-laundry', name: 'Laundry', icon: '🧺', area: 'chores', steps: [
    { title: 'Gather dirty clothes into one pile', tip: 'Floor, chair, bathroom, bag. Just grab, don’t sort yet.', minutes: 5, smaller: ['Pick up what’s on the floor', 'Check the chair and the bed', 'Grab towels from the bathroom'] },
    { title: 'Sort: darks, lights, delicates', minutes: 5, smaller: ['Pull out anything white or light', 'Pull out anything delicate', 'Everything else is darks'] },
    { title: 'Load the washing machine', tip: 'Don’t pack it tight. Fill about ¾.', minutes: 3 },
    { title: 'Add detergent', minutes: 1 },
    { title: 'Start the machine', tip: 'Then set a timer so you don’t forget it.', minutes: 1 },
    { title: 'Wait for the wash', tip: 'Set a timer and go do something else.', minutes: 45 },
    { title: 'Move clothes to the dryer (or hang them)', minutes: 5 },
    { title: 'Fold clothes', tip: 'Fold straight off the pile. Good enough is good enough.', minutes: 15, smaller: ['Fold the tops', 'Fold the bottoms', 'Pair the socks', 'Towels last'] },
    { title: 'Put clothes away', minutes: 10, smaller: ['Put away one pile', 'Then the next', 'Hang anything that hangs'] },
  ] },
  { id: 'g-tidy-room', name: 'Tidy my room', icon: '🛏️', area: 'chores', steps: [
    { title: 'Put on music and open the window', minutes: 1 },
    { title: 'Rubbish: grab a bag and bin anything that’s trash', minutes: 5, smaller: ['Wrappers and packaging', 'Old receipts and paper', 'Empty bottles'] },
    { title: 'Dishes: take every cup and plate to the kitchen', minutes: 3 },
    { title: 'Clothes: dirty in the basket, clean folded or hung', minutes: 10 },
    { title: 'Make the bed', minutes: 3 },
    { title: 'Clear one surface (desk or nightstand)', minutes: 5 },
    { title: 'Floor: pick up anything left', minutes: 5 },
    { title: 'Quick hoover or sweep', minutes: 5 },
  ] },
  { id: 'g-dishes', name: 'Do the dishes', icon: '🍽️', area: 'chores', steps: [
    { title: 'Clear the sink', minutes: 2 },
    { title: 'Scrape plates into the bin', minutes: 3 },
    { title: 'Fill the sink with hot soapy water (or load the dishwasher)', minutes: 2 },
    { title: 'Wash glasses and cups first', minutes: 5 },
    { title: 'Then plates and bowls', minutes: 5 },
    { title: 'Then cutlery, then pots and pans', minutes: 8 },
    { title: 'Dry or leave on the rack', minutes: 3 },
    { title: 'Wipe the counter', minutes: 2 },
  ] },
  { id: 'g-kitchen', name: 'Clean the kitchen', icon: '🧽', area: 'chores', steps: [
    { title: 'Put away anything that has a home', minutes: 5 },
    { title: 'Dishes in the sink or dishwasher', minutes: 10 },
    { title: 'Wipe counters and the stovetop', minutes: 5 },
    { title: 'Take out the rubbish and recycling', minutes: 3 },
    { title: 'Sweep the floor', minutes: 5 },
  ] },
  { id: 'g-shower', name: 'Shower', icon: '🚿', area: 'hygiene', steps: [
    { title: 'Get a towel and clean clothes ready', minutes: 2 },
    { title: 'Turn the water on', tip: 'That’s the hardest bit. Once it’s on, you’re in.', minutes: 1 },
    { title: 'Get in', minutes: 1 },
    { title: 'Wash hair (if it’s a hair day)', minutes: 5 },
    { title: 'Wash body', minutes: 5 },
    { title: 'Rinse and get out', minutes: 2 },
    { title: 'Dry off, moisturise, get dressed', minutes: 5 },
  ] },
  { id: 'g-teeth', name: 'Brush teeth & wash face', icon: '🪥', area: 'hygiene', steps: [
    { title: 'Walk to the sink', minutes: 1 },
    { title: 'Brush teeth (2 minutes)', minutes: 2 },
    { title: 'Floss or mouthwash', minutes: 1 },
    { title: 'Wash your face', minutes: 2 },
    { title: 'Moisturise', minutes: 1 },
  ] },
  { id: 'g-ready', name: 'Get ready to leave', icon: '👟', area: 'hygiene', steps: [
    { title: 'Check what time you need to leave', minutes: 1 },
    { title: 'Get dressed', minutes: 10 },
    { title: 'Hair and face', minutes: 10 },
    { title: 'Pack your bag: keys, phone, wallet, charger', minutes: 3 },
    { title: 'Water bottle and snack', minutes: 2 },
    { title: 'Shoes and coat on', minutes: 2 },
    { title: 'Leave!', minutes: 1 },
  ] },
  { id: 'g-cook', name: 'Make a simple meal', icon: '🍳', area: 'meals', steps: [
    { title: 'Pick what you’re making', tip: 'Simple counts. Pasta, eggs, a wrap.', minutes: 2 },
    { title: 'Get out everything you need', minutes: 3 },
    { title: 'Prep: wash and chop', minutes: 10 },
    { title: 'Cook', minutes: 15 },
    { title: 'Plate it up and eat', minutes: 15 },
    { title: 'Put leftovers away and soak the pan', minutes: 3 },
  ] },
  { id: 'g-study', name: 'Study session', icon: '📚', area: 'school', steps: [
    { title: 'Clear your desk and get water', minutes: 2 },
    { title: 'Phone face down or in another room', minutes: 1 },
    { title: 'Open the one thing you’re working on', minutes: 1 },
    { title: 'Write down what “done” looks like for this session', minutes: 2 },
    { title: 'Focus for 25 minutes', minutes: 25, smaller: ['Just read the first page', 'Write one sentence', 'Do one practice question'] },
    { title: 'Break: stand up, stretch', minutes: 5 },
    { title: 'Another 25 minutes', minutes: 25 },
    { title: 'Write down where you stopped', minutes: 2 },
  ] },
  { id: 'g-errands', name: 'Run errands', icon: '🛍️', area: 'errands', steps: [
    { title: 'List every stop', minutes: 3 },
    { title: 'Put them in an order that makes sense', minutes: 2 },
    { title: 'Grab bags, list, wallet', minutes: 2 },
    { title: 'Go to the first stop', minutes: 20 },
    { title: 'The rest of the stops', minutes: 40 },
    { title: 'Unpack when you get home', minutes: 10 },
  ] },
  { id: 'g-admin', name: 'Life admin (emails & bills)', icon: '📬', area: 'admin', steps: [
    { title: 'Open your email', minutes: 1 },
    { title: 'Delete or archive anything you don’t need', minutes: 5 },
    { title: 'Reply to the quick ones (under 2 minutes)', minutes: 10 },
    { title: 'Write down the bigger ones as tasks', minutes: 5 },
    { title: 'Pay any bill that’s due', minutes: 5 },
    { title: 'Close the tab. Done for today.', minutes: 1 },
  ] },
  { id: 'g-bedtime', name: 'Wind down for bed', icon: '🌙', area: 'hygiene', steps: [
    { title: 'Plug in your phone (away from the bed)', minutes: 1 },
    { title: 'Teeth and face', minutes: 5 },
    { title: 'Pyjamas on', minutes: 2 },
    { title: 'Lay out tomorrow’s clothes', minutes: 3 },
    { title: 'Lights low, something calm for 10 minutes', minutes: 10 },
    { title: 'Lights off', minutes: 1 },
  ] },
];

/** Generic steps for anything without a template. */
export function genericSteps(title: string) {
  return [
    { title: `Get everything you need for “${title}” in one place`, minutes: 5 },
    { title: 'Do just the first 5 minutes', minutes: 5, smaller: ['Open it / pick it up', 'Do the very first tiny bit'] },
    { title: 'Keep going on the main part', minutes: 15 },
    { title: 'Finish up and put things away', minutes: 5 },
  ];
}
