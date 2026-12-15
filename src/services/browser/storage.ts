import type { StorageService } from '../types';

// Tiny IndexedDB key/value store with a localStorage fallback.
const DB = 'neurotica-db';
const STORE = 'kv';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function createBrowserStorage(): StorageService {
  let dbp: Promise<IDBDatabase> | null = null;
  const hasIdb = typeof indexedDB !== 'undefined';
  const db = () => (dbp ??= openDb());
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const d = await db();
    return new Promise<T>((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  };
  return {
    report: () => (hasIdb ? { capability: 'full', note: 'Saved on this device in IndexedDB. Clearing site data erases it, so export a backup now and then.' } : { capability: 'partial', note: 'IndexedDB unavailable; using localStorage.' }),
    async load<T>(key: string) {
      try {
        if (hasIdb) return ((await tx('readonly', (s) => s.get(key))) as T) ?? null;
      } catch (e) { console.warn('IDB load failed, falling back', e); }
      try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
    },
    async save<T>(key: string, value: T) {
      try {
        if (hasIdb) { await tx('readwrite', (s) => s.put(value as any, key)); return; }
      } catch (e) { console.warn('IDB save failed, falling back', e); }
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn('No persistent storage available', e); }
    },
    async remove(key: string) {
      try { if (hasIdb) await tx('readwrite', (s) => s.delete(key)); } catch { /* ignore */ }
      try { localStorage.removeItem(key); } catch { /* ignore */ }
    },
  };
}
