import { useSyncExternalStore } from 'react';
import { isFolderAppearance, type FolderAppearance } from '../core/folder-appearance';
import { PAGES_SOURCE } from '../core/paths';

const scope = `${import.meta.env.BASE_URL}:${PAGES_SOURCE ? 'sources' : 'library'}`;
const values = new Map<string, FolderAppearance>();
const touched = new Set<string>();
const listeners = new Set<() => void>();
let loading: Promise<void> | undefined;
let writing = Promise.resolve();
const notify = () => listeners.forEach(listener => listener());

function storage(write?: { path: string; value?: FolderAppearance }): Promise<unknown[]> {
  return new Promise(resolve => {
    let settled = false;
    let db: IDBDatabase | undefined;
    let tx: IDBTransaction | undefined;
    let records: unknown[] = [];
    const finish = () => { if (settled) return; settled = true; clearTimeout(timer); db?.close(); resolve(records); };
    const timer = setTimeout(() => { try { tx?.abort(); } catch { /* transaction finished */ } finish(); }, 1000);
    try {
      const request = indexedDB.open('snippet-manager-folder-appearance', 1);
      request.onupgradeneeded = () => {
        if (settled) { request.transaction?.abort(); return; }
        const store = request.result.createObjectStore('folders', { keyPath: ['scope', 'path'] });
        store.createIndex('scope', 'scope');
      };
      request.onerror = request.onblocked = finish;
      request.onsuccess = () => {
        db = request.result;
        if (settled) { db.close(); return; }
        try {
          tx = db.transaction('folders', write ? 'readwrite' : 'readonly');
          tx.oncomplete = tx.onerror = tx.onabort = finish;
          const store = tx.objectStore('folders');
          if (write) {
            if (write.value) store.put({ scope, path: write.path, value: write.value });
            else store.delete([scope, write.path]);
          } else {
            const read = store.index('scope').getAll(scope);
            read.onsuccess = () => { records = read.result; };
          }
        } catch { finish(); }
      };
    } catch { finish(); }
  });
}

function load() {
  return loading ??= storage().then(records => {
    for (const record of records) {
      const item = record as { path?: unknown; value?: unknown } | null;
      if (item && typeof item.path === 'string' && !touched.has(item.path) && isFolderAppearance(item.value)) values.set(item.path, item.value);
    }
    notify();
  });
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  void load();
  return () => { listeners.delete(listener); };
}
export function useFolderAppearance(path?: string) {
  return useSyncExternalStore(subscribe, () => path ? values.get(path) : undefined, () => undefined);
}
export function setFolderAppearance(path: string, value?: FolderAppearance) {
  if (value && !isFolderAppearance(value)) return;
  touched.add(path);
  if (value) values.set(path, value); else values.delete(path);
  notify();
  writing = writing.then(() => storage({ path, value })).then(() => undefined, () => undefined);
}
