// ─────────────────────────────────────────────────────────────
// Module, feature and tracking-field definitions.
// SOURCE OF TRUTH for the Adaptive Complexity system. The SQL seed for
// module_definitions / feature_definitions / tracking_field_definitions
// is generated from this file (`npm run gen:defs`) and a test checks
// the two match.
//
// Levels: 1 Unbothered · 2 Casually Organized · 3 Type A ·
//         4 Certified Neurotic · 5 Neurotica Supreme
// A feature/field appears by default when its `level` ≤ the user's
// effective level. `essential` items always show. `layer: 'quick'`
// features (one-tap actions) show at every level.
// ─────────────────────────────────────────────────────────────

export type Level = 1 | 2 | 3 | 4 | 5;
export type Layer = 'quick' | 'everyday' | 'advanced';
export type FieldType = 'text' | 'longtext' | 'number' | 'money' | 'date' | 'time' | 'select' | 'multiselect' | 'boolean' | 'rating' | 'photo' | 'photos' | 'tags' | 'measurement' | 'link' | 'custom';

export interface FeatureDef {
  id: string;
  label: string;
  layer: Layer;
  level: Level;
  essential?: boolean; // safety/core: never hidden
  gamified?: boolean; // also governed by the gamification setting
  deps?: string[]; // other feature ids in the same module
  defaultVisible?: boolean; // false = off even when the level allows (opt-in)
}

export interface FieldDef {
  id: string; // `${entity}.${name}`
  label: string;
  type: FieldType;
  level: Level;
  essential?: boolean; // required for the record to make sense
  options?: string[];
  validation?: { min?: number; max?: number; maxLength?: number; pattern?: string };
  defaultVisible?: boolean;
}

export interface ModuleDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  room: 'bedroom' | 'bathroom' | 'kitchen' | 'utility' | 'office' | 'living' | 'balcony' | 'any';
  furniture: string; // anchor in the apartment
  inMinimalSetup: boolean; // enabled when onboarding is skipped
  essentialReminders: boolean; // reminders that simplicity mode never mutes without explicit permission
  sensitive?: boolean; // health, reproductive, financial, journal data
  features: FeatureDef[];
  fields: FieldDef[];
}

const q = (id: string, label: string, extra: Partial<FeatureDef> = {}): FeatureDef => ({ id, label, layer: 'quick', level: 1, ...extra });
const e = (id: string, label: string, level: Level, extra: Partial<FeatureDef> = {}): FeatureDef => ({ id, label, layer: 'everyday', level, ...extra });
const a = (id: string, label: string, level: Level, extra: Partial<FeatureDef> = {}): FeatureDef => ({ id, label, layer: 'advanced', level, ...extra });
const f = (id: string, label: string, type: FieldType, level: Level, extra: Partial<FieldDef> = {}): FieldDef => ({ id, label, type, level, ...extra });

// Features every tracker gets, so behaviour is consistent.
const common = (bulk: Level = 5): FeatureDef[] => [
  e('history', 'Completion history', 2),
  a('analytics', 'Analytics', 3),
  a('custom_fields', 'Custom tracking fields', 4),
  a('cross_tracker', 'Cross-tracker comparisons', 4, { deps: ['analytics'] }),
  a('bulk_edit', 'Bulk editing', bulk),
  a('import_export', 'Spreadsheet import & export', 5),
];

export const MODULES: ModuleDef[] = [
  {
    id: 'routines', name: 'Routines & reminders', icon: '⏰', room: 'bedroom', furniture: 'alarm_clock', inMinimalSetup: true, essentialReminders: false,
    description: 'Morning, night and any custom routines, with reminders that stay until you answer.',
    features: [q('complete', 'Mark routine done', { essential: true }), q('low_energy', 'Low-energy version', { essential: true }), e('steps', 'Step-by-step checklist', 1), e('templates', 'Templates', 2), e('custom_schedule', 'Custom schedules', 3), e('timers', 'Step timers', 3), e('step_types', 'Quantity, photo and measurement steps', 4), a('nested', 'Nested routines', 4), a('conditional', 'Conditional schedules', 5), ...common(4)],
    fields: [f('routine.name', 'Name', 'text', 1, { essential: true, validation: { maxLength: 120 } }), f('routine.time', 'Time', 'time', 1), f('routine.icon', 'Icon & colour', 'custom', 2), f('routine.category', 'Category', 'select', 3), f('routine.priority', 'Priority', 'select', 3), f('routine.est_minutes', 'Estimated time', 'number', 3), f('routine.deadline', 'Deadline / completion window', 'time', 4), f('routine.description', 'Description', 'longtext', 4)],
  },
  {
    id: 'tasks', name: 'Tasks & productivity', icon: '✅', room: 'office', furniture: 'computer', inMinimalSetup: true, essentialReminders: false,
    description: 'To-dos, brain dump, subtasks and projects.',
    features: [q('complete', 'Tick off a task', { essential: true }), q('brain_dump', 'Brain-dump inbox', { essential: true }), e('due_dates', 'Due dates', 1), e('subtasks', 'Subtasks', 2), e('priorities', 'Priorities', 2), e('recurring', 'Recurring tasks', 3), e('projects', 'Projects', 3), a('kanban', 'Kanban view', 4, { deps: ['projects'] }), a('dependencies', 'Dependencies', 4), a('time_tracking', 'Actual time spent', 4), ...common()],
    fields: [f('task.title', 'Title', 'text', 1, { essential: true, validation: { maxLength: 500 } }), f('task.due', 'Due date', 'date', 1), f('task.priority', 'Priority', 'select', 2, { options: ['low', 'medium', 'high'] }), f('task.notes', 'Notes', 'longtext', 2), f('task.tags', 'Tags', 'tags', 3), f('task.estimate', 'Estimated time', 'number', 3), f('task.project', 'Project', 'select', 3), f('task.actual', 'Actual time', 'number', 4), f('task.attachments', 'Attachments', 'photos', 4)],
  },
  {
    id: 'habits', name: 'Habits & fruit garden', icon: '🍓', room: 'balcony', furniture: 'habit_garden', inMinimalSetup: true, essentialReminders: false,
    description: 'Habits that grow fruit-bearing plants. Missed days pause growth, never kill it.',
    features: [q('check_in', 'Check in', { essential: true }), e('garden', 'Fruit garden', 1, { gamified: true }), e('streaks', 'Flexible streaks & rest days', 2), e('targets', 'Quantity targets', 3), e('linked', 'Link to routines', 3), a('harvest_log', 'Harvest history & stats', 3, { gamified: true }), ...common()],
    fields: [f('habit.name', 'Habit', 'text', 1, { essential: true }), f('habit.fruit', 'Fruit', 'select', 1), f('habit.schedule', 'How often', 'custom', 2), f('habit.target', 'Target amount', 'number', 3), f('habit.plant_name', 'Plant nickname', 'text', 3), f('habit.description', 'Description', 'longtext', 4)],
  },
  {
    id: 'medication', name: 'Medication', icon: '💊', room: 'bathroom', furniture: 'medicine_cabinet', inMinimalSetup: false, essentialReminders: true, sensitive: true,
    description: 'Doses, reminders and refills. Never suggests doses or encourages extra doses.',
    features: [q('take', 'Mark dose taken', { essential: true }), q('skip_delay', 'Skip or delay a dose', { essential: true }), e('schedule', 'Dose schedules', 1, { essential: true }), e('as_needed', 'As-needed logging', 2), e('adherence', 'Adherence history', 2), e('refills', 'Refill reminders & stock', 3), e('side_effects', 'Side-effect log', 3), a('prescriber', 'Prescriber & pharmacy', 4), a('change_timeline', 'Medication change timeline', 4), ...common()],
    fields: [f('med.name', 'Medication', 'text', 1, { essential: true }), f('med.times', 'Times', 'time', 1, { essential: true }), f('med.dosage', 'Dosage (as on your label)', 'text', 2), f('med.photo', 'Photo', 'photo', 3), f('med.quantity', 'Pills left', 'number', 3), f('med.refill_at', 'Refill when below', 'number', 3), f('med.notes', 'Notes', 'longtext', 3), f('med.prescriber', 'Prescriber', 'text', 4), f('med.pharmacy', 'Pharmacy', 'text', 4), f('med.rx_expires', 'Prescription expires', 'date', 4)],
  },
  {
    id: 'skincare', name: 'Skincare', icon: '🧴', room: 'bathroom', furniture: 'vanity', inMinimalSetup: false, essentialReminders: false,
    description: 'From “did I do my skincare?” to full ingredient and progress tracking.',
    features: [q('am', 'Morning skincare done', { essential: true }), q('pm', 'Evening skincare done', { essential: true }), e('reminders', 'Basic reminders', 1), e('products', 'Product names', 2), e('steps', 'Routine steps', 2), e('history', 'Completion history', 2), e('inventory', 'Product inventory', 3), e('weekday_routines', 'Different routines for different days', 3), e('usage', 'Product usage history', 3), e('photos', 'Progress photos', 3), a('ingredients', 'Ingredients & actives', 4), a('expiry', 'Expiration dates', 4), a('reactions', 'Product reactions', 4), a('concerns', 'Skin concern ratings', 4), a('compare', 'Side-by-side photo comparison', 4, { deps: ['photos'] }), a('custom_fields', 'Custom tracking fields', 5), a('timeline', 'Treatment timelines', 5), a('usage_analytics', 'Product usage analytics', 5, { deps: ['usage'] }), a('cost', 'Cost analysis', 5), a('cross_tracker', 'Compare with cycle, sleep and other logs', 5), a('conditional', 'Advanced conditional scheduling', 5), a('bulk_edit', 'Bulk editing', 5), a('import_export', 'Spreadsheet import & export', 5)],
    fields: [f('product.name', 'Product', 'text', 2, { essential: true }), f('product.category', 'Category', 'select', 2, { options: ['Cleanser', 'Toner', 'Serum', 'Moisturiser', 'Sunscreen', 'Treatment', 'Mask', 'Other'] }), f('product.brand', 'Brand', 'text', 3), f('product.photo', 'Photo', 'photo', 3), f('product.quantity', 'Amount left', 'measurement', 3), f('product.status', 'Active / paused / discontinued', 'select', 3), f('product.ingredients', 'Ingredients', 'longtext', 4), f('product.actives', 'Active ingredients', 'tags', 4), f('product.concerns', 'Targets', 'tags', 4), f('product.opened', 'Opened on', 'date', 4), f('product.expires', 'Expires', 'date', 4), f('product.pao', 'Good for after opening', 'number', 4), f('product.reactions', 'Reactions', 'longtext', 4), f('product.rating', 'Your rating', 'rating', 4), f('product.price', 'Price', 'money', 5), f('product.purchased', 'Purchased on', 'date', 5), f('product.repurchase', 'Would repurchase', 'boolean', 5)],
  },
  {
    id: 'beauty', name: 'Haircare & beauty', icon: '💇🏾‍♀️', room: 'bathroom', furniture: 'shower', inMinimalSetup: false, essentialReminders: false,
    description: 'Wash days, treatments, nails, lashes, hair removal and products.',
    features: [q('log', 'Log wash day / treatment'), e('schedules', 'Wash & maintenance schedules', 1), e('appointments', 'Nail & lash appointments', 2), e('products', 'Hair & beauty products', 3), e('photos', 'Hair progress photos', 3), a('color_history', 'Colour & bleach history', 4), a('protective', 'Protective style tracking', 3), a('expenses', 'Beauty expenses', 4), ...common()],
    fields: [f('beauty.type', 'What', 'select', 1, { essential: true }), f('beauty.date', 'When', 'date', 1, { essential: true }), f('beauty.notes', 'Notes', 'longtext', 2), f('beauty.products', 'Products used', 'tags', 3), f('beauty.photo', 'Photo', 'photo', 3), f('beauty.cost', 'Cost', 'money', 4), f('beauty.salon', 'Salon / tech', 'text', 4)],
  },
  {
    id: 'cycle', name: 'Menstrual cycle', icon: '🩸', room: 'bathroom', furniture: 'period_drawer', inMinimalSetup: false, essentialReminders: false, sensitive: true,
    description: 'Periods, symptoms and estimates. Estimates are not contraception.',
    features: [q('start_end', 'Period started / ended', { essential: true }), e('predictions', 'Estimated next period', 1), e('flow', 'Flow & spotting', 2), e('symptoms', 'Symptoms & mood', 2), e('phases', 'Estimated phases & ovulation window', 3), e('pms', 'PMS reminders', 3), e('supplies', 'Period product stock', 3), a('birth_control', 'Birth control tracking', 4), a('libido_discharge', 'Discharge & libido', 4, { defaultVisible: false }), a('sexual_activity', 'Sexual activity log (optional)', 5, { defaultVisible: false }), a('adjust_routines', 'Adjust routines around your cycle', 4), ...common()],
    fields: [f('cycle.date', 'Date', 'date', 1, { essential: true }), f('cycle.flow', 'Flow', 'select', 2, { options: ['spotting', 'light', 'medium', 'heavy'] }), f('cycle.symptoms', 'Symptoms', 'tags', 2), f('cycle.mood', 'Mood', 'tags', 2), f('cycle.cramps', 'Cramps', 'rating', 3), f('cycle.notes', 'Notes', 'longtext', 3), f('cycle.discharge', 'Discharge', 'select', 4, { defaultVisible: false }), f('cycle.libido', 'Libido', 'rating', 4, { defaultVisible: false })],
  },
  {
    id: 'sleep', name: 'Sleep', icon: '🛏️', room: 'bedroom', furniture: 'bed', inMinimalSetup: false, essentialReminders: false,
    description: 'Bedtimes, wake times, naps and how you slept.',
    features: [q('log', 'Log last night'), e('schedule', 'Bedtime & wake-up schedule', 1), e('quality', 'Sleep quality', 2), e('naps', 'Naps', 2), e('goals', 'Sleep goals', 3), a('correlations', 'Sleep vs mood, energy, routines', 4), ...common()],
    fields: [f('sleep.bed', 'Went to bed', 'time', 1, { essential: true }), f('sleep.wake', 'Woke up', 'time', 1, { essential: true }), f('sleep.quality', 'Quality', 'rating', 2), f('sleep.notes', 'Notes', 'longtext', 3), f('sleep.wakeups', 'Times woke up', 'number', 4)],
  },
  {
    id: 'wardrobe', name: 'Clothing inventory', icon: '👚', room: 'bedroom', furniture: 'wardrobe', inMinimalSetup: false, essentialReminders: false,
    description: 'From a photo and a name to cost-per-wear and NFC storage bags.',
    features: [q('add', 'Add an item'), e('photos', 'Clothing photos', 1), e('categories', 'Basic categories', 1), e('saved_outfits', 'Saved outfits', 2), e('locations', 'Storage locations', 3), e('laundry', 'Laundry status', 3), e('seasonal', 'Seasonal categories', 3), e('outfit_calendar', 'Outfit calendar', 3), a('purchase_history', 'Purchase history', 4), a('condition', 'Clothing condition', 4), a('wear_history', 'Wear history', 4), a('cost_per_wear', 'Cost per wear', 5, { deps: ['wear_history'] }), a('custom_fields', 'Custom attributes', 5), a('filtering', 'Detailed inventory filtering', 5), a('containers', 'Bag & container identifiers', 5), a('bulk_edit', 'Bulk inventory management', 5), a('import_export', 'Spreadsheet import & export', 5), a('nfc_led', 'NFC & LED storage (Android, later)', 5, { defaultVisible: false }), a('donate', 'Donation & resale lists', 4)],
    fields: [f('item.photo', 'Photo', 'photo', 1), f('item.name', 'Name', 'text', 1, { essential: true }), f('item.category', 'Category', 'select', 1), f('item.color', 'Colour', 'text', 2), f('item.size', 'Size', 'text', 2), f('item.brand', 'Brand', 'text', 2), f('item.location', 'Storage location', 'text', 3), f('item.laundry', 'Laundry status', 'select', 3, { options: ['clean', 'worn', 'in wash', 'drying'] }), f('item.season', 'Season', 'multiselect', 3), f('item.material', 'Material', 'text', 4), f('item.measurements', 'Measurements', 'measurement', 4), f('item.fit', 'Fit & length', 'text', 4), f('item.purchased', 'Purchased on', 'date', 4), f('item.price', 'Price', 'money', 4), f('item.condition', 'Condition', 'select', 4), f('item.container', 'Bag / container ID', 'text', 5), f('item.nfc', 'NFC tag', 'text', 5, { defaultVisible: false })],
  },
  {
    id: 'outfits', name: 'Outfit planning', icon: '🪞', room: 'bedroom', furniture: 'mirror', inMinimalSetup: false, essentialReminders: false,
    description: 'Build outfits from your wardrobe, plan them, pack them.',
    features: [q('log_ootd', 'Log today’s outfit'), e('builder', 'Outfit builder', 2), e('saved', 'Saved outfits', 2), e('calendar', 'Outfit calendar', 3), e('occasions', 'Occasions & seasons', 3), a('packing', 'Packing lists', 4), a('availability', 'Hide items in the wash', 4), a('inspiration', 'Inspiration gallery', 4), ...common()],
    fields: [f('outfit.photo', 'Photo', 'photo', 1), f('outfit.name', 'Name', 'text', 2), f('outfit.items', 'Items', 'custom', 2), f('outfit.occasion', 'Occasion', 'select', 3), f('outfit.season', 'Season', 'select', 3), f('outfit.notes', 'Notes', 'longtext', 4)],
  },
  {
    id: 'finances', name: 'Finances & bills', icon: '💸', room: 'office', furniture: 'safe', inMinimalSetup: false, essentialReminders: true, sensitive: true,
    description: 'Bills and paydays up front; budgets, debts and reports when you want them.',
    features: [q('pay', 'Mark a bill paid', { essential: true }), q('log_spend', 'Log a purchase'), e('bills', 'Bill reminders', 1, { essential: true }), e('subscriptions', 'Subscriptions & trials', 2), e('budget', 'Monthly budget', 2), e('categories', 'Spending categories', 2), e('paydays', 'Payday calendar & expected income', 3), e('savings', 'Savings goals & sinking funds', 3), e('partial', 'Partial payments', 3), a('debts', 'Credit cards & debt payoff', 4), a('bnpl', 'Installments & buy-now-pay-later', 4), a('safe_to_spend', 'Safe-to-spend estimate', 3), a('reports', 'Financial reports', 4), ...common()],
    fields: [f('bill.name', 'Bill', 'text', 1, { essential: true }), f('bill.amount', 'Amount', 'money', 1, { essential: true }), f('bill.due', 'Due date', 'date', 1, { essential: true }), f('bill.autopay', 'Autopay', 'boolean', 2), f('bill.category', 'Category', 'select', 2), f('bill.remind_days', 'Remind days before', 'number', 3), f('bill.account', 'Paid from account', 'text', 4), f('bill.notes', 'Notes', 'longtext', 4)],
  },
  {
    id: 'chores', name: 'Household chores', icon: '🧹', room: 'utility', furniture: 'cleaning_supplies', inMinimalSetup: false, essentialReminders: false,
    description: 'Room-by-room checklists and recurring chores.',
    features: [q('done', 'Mark chore done', { essential: true }), e('recurring', 'Daily, weekly & monthly chores', 1), e('rooms', 'Room-by-room checklists', 2), e('last_cleaned', 'Last-cleaned dates', 2), e('deep_clean', 'Deep-clean schedules', 3), e('supplies', 'Cleaning supply stock', 3), a('durations', 'Estimated durations', 3), a('seasonal', 'Seasonal maintenance', 4), a('shared', 'Shared household chores (later)', 5, { defaultVisible: false }), ...common()],
    fields: [f('chore.name', 'Chore', 'text', 1, { essential: true }), f('chore.room', 'Room', 'select', 2), f('chore.minutes', 'Takes about', 'number', 3), f('chore.notes', 'Notes', 'longtext', 4)],
  },
  {
    id: 'laundry', name: 'Laundry', icon: '🧺', room: 'utility', furniture: 'washer', inMinimalSetup: false, essentialReminders: false,
    description: 'Laundry days, bedding and towels, linked to your wardrobe.',
    features: [q('done', 'Laundry done', { essential: true }), e('schedule', 'Laundry schedule', 1), e('bedding_towels', 'Bedding & towel schedules', 2), e('dry_cleaning', 'Dry-cleaning reminders', 3), e('products', 'Laundry product stock', 3), a('clothing_link', 'Update clothing laundry status', 4), ...common()],
    fields: [f('load.type', 'Load', 'select', 1), f('load.date', 'When', 'date', 1, { essential: true }), f('load.notes', 'Notes', 'longtext', 3)],
  },
  {
    id: 'groceries', name: 'Grocery inventory', icon: '🧊', room: 'kitchen', furniture: 'fridge', inMinimalSetup: false, essentialReminders: false,
    description: 'What’s in the fridge, freezer and pantry, and what’s running low.',
    features: [q('add', 'Add to shopping list'), e('shopping_lists', 'Shopping lists', 1), e('inventory', 'Food inventory', 2), e('expiry', 'Expiry reminders', 3), e('low_stock', 'Low-stock reminders', 3), e('locations', 'Fridge / freezer / pantry', 3), a('purchase_history', 'Purchase history & spend', 4), a('barcode', 'Barcode scanning (later)', 5, { defaultVisible: false }), ...common()],
    fields: [f('food.name', 'Item', 'text', 1, { essential: true }), f('food.quantity', 'Quantity', 'number', 2), f('food.location', 'Where', 'select', 3, { options: ['fridge', 'freezer', 'pantry'] }), f('food.expires', 'Use by', 'date', 3), f('food.opened', 'Opened on', 'date', 4), f('food.price', 'Price', 'money', 4), f('food.category', 'Category', 'select', 3)],
  },
  {
    id: 'meals', name: 'Meal planning', icon: '🍳', room: 'kitchen', furniture: 'stove', inMinimalSetup: false, essentialReminders: false,
    description: 'Plan meals and save recipes. Nutrition tracking is optional and never rewards restriction.',
    features: [q('log', 'Log what you ate'), e('calendar', 'Meal calendar', 2), e('recipes', 'Saved recipes', 2), e('shopping_link', 'Add ingredients to shopping list', 3), e('availability', 'What can I make with what I have', 4), e('leftovers', 'Leftover tracking', 3), a('meal_prep', 'Meal-prep routines', 4), a('nutrition', 'Optional nutrition fields', 5, { defaultVisible: false }), ...common()],
    fields: [f('meal.what', 'What', 'text', 1, { essential: true }), f('meal.slot', 'Meal', 'select', 1, { options: ['breakfast', 'lunch', 'dinner', 'snack'] }), f('meal.photo', 'Photo', 'photo', 2), f('recipe.ingredients', 'Ingredients', 'longtext', 2), f('recipe.steps', 'Instructions', 'longtext', 2), f('recipe.time', 'Prep & cook time', 'number', 3), f('meal.calories', 'Calories', 'number', 5, { defaultVisible: false })],
  },
  {
    id: 'hydration', name: 'Hydration', icon: '💧', room: 'kitchen', furniture: 'water_bottle', inMinimalSetup: false, essentialReminders: false,
    description: 'Quick-add water toward a goal you set.',
    features: [q('add', 'Add water', { essential: true }), e('goal', 'Daily goal', 1), e('reminders', 'Hydration reminders', 2), e('bottles', 'Custom bottle sizes', 3), ...common()],
    fields: [f('water.amount', 'Amount', 'number', 1, { essential: true }), f('water.unit', 'Unit', 'select', 3, { options: ['glass', 'ml', 'oz'] })],
  },
  {
    id: 'school_work', name: 'School & work', icon: '🎒', room: 'office', furniture: 'computer', inMinimalSetup: false, essentialReminders: false,
    description: 'Classes, assignments, exams, shifts and paydays.',
    features: [q('done', 'Mark assignment / shift done'), e('assignments', 'Assignments & exams', 1), e('classes', 'Class schedule', 2), e('shifts', 'Work shifts', 2), e('study', 'Study sessions', 3), e('grades', 'Grades', 3), a('hours_earnings', 'Hours & earnings', 4), a('applications', 'Job applications', 4), a('work_expenses', 'Work expenses', 4), ...common()],
    fields: [f('assignment.title', 'Title', 'text', 1, { essential: true }), f('assignment.due', 'Due', 'date', 1, { essential: true }), f('assignment.course', 'Class', 'select', 2), f('assignment.type', 'Type', 'select', 3), f('assignment.grade', 'Grade', 'text', 3), f('assignment.weight', 'Weight', 'number', 4)],
  },
  {
    id: 'reading', name: 'Books & reading', icon: '📚', room: 'living', furniture: 'bookshelf', inMinimalSetup: false, essentialReminders: false,
    description: 'What you’re reading, what’s next, and what you thought.',
    features: [q('progress', 'Log reading progress'), e('lists', 'To-read & reading lists', 1), e('ratings', 'Ratings & reviews', 2), e('pages', 'Page tracking', 2), e('sessions', 'Reading sessions', 3), e('goals', 'Reading goals', 3), a('quotes', 'Favourite quotes', 4), a('stats', 'Reading statistics', 4), ...common()],
    fields: [f('book.title', 'Title', 'text', 1, { essential: true }), f('book.author', 'Author', 'text', 1), f('book.status', 'Status', 'select', 1), f('book.rating', 'Rating', 'rating', 2), f('book.pages', 'Pages', 'number', 2), f('book.notes', 'Notes', 'longtext', 3), f('book.collection', 'Collection', 'tags', 3), f('book.started', 'Started', 'date', 4), f('book.finished', 'Finished', 'date', 4)],
  },
  {
    id: 'media', name: 'Movies & TV', icon: '📺', room: 'living', furniture: 'tv', inMinimalSetup: false, essentialReminders: false,
    description: 'Watchlists, episodes and ratings.',
    features: [q('watched', 'Mark watched'), e('watchlist', 'Watchlists', 1), e('ratings', 'Ratings & notes', 2), e('episodes', 'Season & episode tracking', 3), e('collections', 'Collections', 3), a('releases', 'Upcoming releases', 4), a('rewatch', 'Rewatch tracking', 4), ...common()],
    fields: [f('media.title', 'Title', 'text', 1, { essential: true }), f('media.kind', 'Movie / show', 'select', 1), f('media.rating', 'Rating', 'rating', 2), f('media.notes', 'Notes', 'longtext', 3), f('media.season', 'Season / episode', 'text', 3), f('media.watched_on', 'Watched on', 'date', 4)],
  },
  {
    id: 'journal', name: 'Journaling & mood', icon: '📓', room: 'living', furniture: 'diary', inMinimalSetup: false, essentialReminders: false, sensitive: true,
    description: 'Write, check in, notice patterns. Private by default.',
    features: [q('mood', 'Log mood'), e('entries', 'Journal entries', 1), e('energy', 'Energy logging', 2), e('prompts', 'Prompts', 2), e('gratitude', 'Gratitude', 3), e('photos', 'Photos', 3), a('trends', 'Mood trends', 3), a('correlations', 'Mood vs sleep, cycle, meds, routines', 4), a('custom_emotions', 'Custom emotions', 4), ...common()],
    fields: [f('entry.text', 'Entry', 'longtext', 1), f('entry.mood', 'Mood', 'select', 1), f('entry.energy', 'Energy', 'rating', 2), f('entry.emotions', 'Emotions', 'tags', 3), f('entry.gratitude', 'Grateful for', 'longtext', 3), f('entry.photo', 'Photo', 'photo', 3)],
  },
  {
    id: 'social', name: 'Social life', icon: '☎️', room: 'living', furniture: 'telephone', inMinimalSetup: false, essentialReminders: false,
    description: 'Birthdays, plans, gift ideas. No friendship scores, ever.',
    features: [q('log', 'Log a hangout'), e('birthdays', 'Birthdays & anniversaries', 1), e('plans', 'Upcoming plans', 2), e('profiles', 'People profiles', 2), e('gifts', 'Gift ideas', 3), e('check_ins', 'Optional check-in reminders', 3, { defaultVisible: false }), a('lent', 'Borrowed & lent items', 4), a('shared_expenses', 'Shared expenses', 4), ...common()],
    fields: [f('person.name', 'Name', 'text', 1, { essential: true }), f('person.birthday', 'Birthday', 'date', 1), f('person.notes', 'Notes', 'longtext', 2), f('person.gifts', 'Gift ideas', 'longtext', 3), f('person.last_seen', 'Last caught up', 'date', 3), f('person.anniversary', 'Anniversary', 'date', 4)],
  },
  {
    id: 'plants', name: 'Real-life plant care', icon: '🪴', room: 'balcony', furniture: 'plant_shelf', inMinimalSetup: false, essentialReminders: false,
    description: 'Your actual plants: check-the-soil reminders, care log, growth photos.',
    features: [q('water', 'Log watering'), e('reminders', 'Soil-check reminders', 1), e('profiles', 'Plant profiles', 2), e('care_log', 'Care history', 2), e('fertilise', 'Fertilising & repotting', 3), e('photos', 'Growth photos', 3), a('compare', 'Side-by-side photos', 4, { deps: ['photos'] }), a('health', 'Pests & health observations', 4), a('propagation', 'Propagation', 4), ...common()],
    fields: [f('plant.name', 'Name', 'text', 1, { essential: true }), f('plant.photo', 'Photo', 'photo', 1), f('plant.check_every', 'Check soil every', 'number', 1), f('plant.species', 'Species', 'text', 2), f('plant.location', 'Location', 'text', 2), f('plant.light', 'Light', 'select', 3), f('plant.humidity', 'Humidity', 'select', 4), f('plant.soil', 'Soil', 'text', 4), f('plant.pot', 'Pot', 'text', 4), f('plant.acquired', 'Got it on', 'date', 4)],
  },
  {
    id: 'pets', name: 'Real-life pet care', icon: '🐾', room: 'living', furniture: 'pet_corner', inMinimalSetup: false, essentialReminders: true,
    description: 'Feeding, meds, vet visits and supplies for your real pets.',
    features: [q('fed', 'Fed / walked / meds given', { essential: true }), e('routines', 'Daily care routines', 1), e('profiles', 'Pet profiles', 1), e('vet', 'Vet appointments & vaccines', 2), e('meds', 'Pet medication schedules', 2, { essential: true }), e('supplies', 'Food & supply stock', 3), a('weight', 'Weight history', 3), a('health_log', 'Health & behaviour log', 4), a('documents', 'Medical documents', 4), a('expenses', 'Pet expenses', 4), a('shared', 'Shared care (later)', 5, { defaultVisible: false }), ...common()],
    fields: [f('pet.name', 'Name', 'text', 1, { essential: true }), f('pet.species', 'Species', 'select', 1, { essential: true }), f('pet.photo', 'Photo', 'photo', 1), f('pet.birthday', 'Birthday / adoption day', 'date', 2), f('pet.breed', 'Breed', 'text', 3), f('pet.weight', 'Weight', 'measurement', 3), f('pet.allergies', 'Allergies', 'longtext', 3, { essential: true }), f('pet.vet', 'Vet', 'text', 3), f('pet.microchip', 'Microchip', 'text', 4), f('pet.insurance', 'Insurance', 'text', 5)],
  },
  {
    id: 'apartment', name: 'Apartment customisation', icon: '🛋️', room: 'any', furniture: 'apartment', inMinimalSetup: true, essentialReminders: false,
    description: 'Decorate your home. Functional furniture is always there; style is up to you.',
    features: [e('themes', 'Room themes', 1), e('decor', 'Decorations', 1, { gamified: true }), e('shop', 'Furniture shop', 2, { gamified: true }), e('edit_mode', 'Edit mode', 2), a('presets', 'Saved room presets', 3), a('dynamic', 'Apartment reacts to your activity', 3), a('seasonal', 'Seasonal decorations', 4, { gamified: true })],
    fields: [],
  },
];

export const LEVELS: { level: Level; name: string; quote: string; bullets: string[] }[] = [
  { level: 1, name: 'Unbothered', quote: 'Just remind me what I need to do.', bullets: ['One-tap logging', 'Basic reminders', 'Simple checklists'] },
  { level: 2, name: 'Casually Organized', quote: 'A little structure never hurt anybody.', bullets: ['Basic routines', 'Simple inventories', 'Completion history'] },
  { level: 3, name: 'Type A', quote: 'I like knowing what’s happening and when.', bullets: ['Custom schedules', 'Progress tracking', 'Standard analytics'] },
  { level: 4, name: 'Certified Neurotic', quote: 'If it can be tracked, I probably wanna track it.', bullets: ['Detailed inventories', 'Advanced analytics', 'Cross-tracker comparisons'] },
  { level: 5, name: 'Neurotica Supreme', quote: 'Everything has a place, a schedule, a category and a spreadsheet.', bullets: ['Custom fields', 'Bulk editing', 'Import & export'] },
];

export const moduleById = (id: string) => MODULES.find((m) => m.id === id);
