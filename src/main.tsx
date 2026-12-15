import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import './index.css';
import App from './App';
import { init } from './store/store';
import { startFoundation } from './foundation';
import { ErrorBoundary } from './ui/ErrorBoundary';

void startFoundation();
init().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>);
});

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { /* sandboxed or unsupported */ }));
}
