import type { NotificationService } from '../types';

export function createBrowserNotifications(isEnabled: () => boolean): NotificationService {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  return {
    report: () => supported
      ? { capability: 'partial', note: 'Works while the app (or an installed PWA) is open. Browsers do not reliably fire scheduled notifications once closed.' }
      : { capability: 'unavailable', note: 'This browser has no Notification API. The in-app reminder queue still works.' },
    permission: () => (supported ? Notification.permission : 'unsupported'),
    async requestPermission() {
      if (!supported) return 'unsupported';
      try { return await Notification.requestPermission(); } catch { return Notification.permission; }
    },
    async show({ title, body, tag, urgent }) {
      if (!supported || !isEnabled() || Notification.permission !== 'granted') return;
      const opts: NotificationOptions & { renotify?: boolean } = { body, tag, icon: './icon.svg', badge: './icon.svg', requireInteraction: urgent, renotify: true };
      try {
        const reg = await navigator.serviceWorker?.getRegistration?.();
        if (reg) { await reg.showNotification(title, opts); return; }
        new Notification(title, opts);
      } catch (e) { console.warn('Notification failed', e); }
    },
  };
}
