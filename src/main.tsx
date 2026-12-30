import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/nunito/400.css';
import { installSparkles } from './ui/sparkle';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import './index.css';
import App from './App';
import { init } from './store/store';
import { startFoundation } from './foundation';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { startNative } from './services/native';

void startFoundation();
init().finally(() => {
  void startNative(); // Android app: hand upcoming alarms to the phone
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>);
});

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { /* sandboxed or unsupported */ }));
}
installSparkles();
// Ask the browser not to clear our data when space is low (it may still say no).
try { void navigator.storage?.persist?.(); } catch { /* not supported */ }
