// Example data on/off without touching your settings, name, theme or features.
import { initialState } from '../core/defaults';
import { getState, replaceState } from './store';

export function loadExamples() {
  const cur = getState(); const next = initialState(Date.now(), true);
  replaceState({ ...next, settings: { ...cur.settings, demoData: true }, apps: cur.apps });
}

/** Clears everything you've logged (example or not) but keeps settings, name, theme and features. */
export function startFresh() {
  const cur = getState(); const next = initialState(Date.now(), false);
  replaceState({ ...next, settings: { ...cur.settings, demoData: false }, apps: cur.apps, plannerSections: cur.plannerSections }, 'Fresh start. It’s all yours.');
}
