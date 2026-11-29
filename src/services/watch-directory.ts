import { isSourcePath } from '../core/source-paths';
import type { DirectoryHandle } from './sources';

interface ChangeRecord {
  type: 'appeared' | 'disappeared' | 'modified' | 'moved' | 'unknown' | 'errored';
  relativePathComponents: string[];
  relativePathMovedFrom?: string[] | null;
}

interface DirectoryObserver {
  observe(handle: DirectoryHandle, options: { recursive: true }): Promise<void>;
  disconnect(): void;
}

const debounceMs = 180;
const pollMs = 8000;

export function watchDirectory(
  handle: DirectoryHandle,
  isBusy: () => boolean,
  refresh: (paths?: ReadonlySet<string>) => Promise<void>,
) {
  const Observer = (window as Window & { FileSystemObserver?: new (callback: (records: ChangeRecord[]) => void) => DirectoryObserver }).FileSystemObserver;
  let observer: DirectoryObserver | undefined;
  let stopped = false;
  let pending: Set<string> | undefined = new Set();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (stopped || (poll !== undefined && document.visibilityState !== 'visible')) return;
      if (isBusy()) { schedule(); return; }
      const paths = pending;
      pending = new Set();
      void refresh(paths);
    }, debounceMs);
  }

  function checkVisible() {
    if (document.visibilityState !== 'visible') return;
    pending = undefined;
    schedule();
  }

  function usePolling() {
    if (stopped || poll !== undefined) return;
    observer?.disconnect();
    poll = setInterval(checkVisible, pollMs);
    window.addEventListener('focus', checkVisible);
    document.addEventListener('visibilitychange', checkVisible);
  }

  async function start() {
    if (!Observer) { usePolling(); return; }
    try {
      observer = new Observer(records => {
        if (stopped || poll !== undefined) return;
        for (const record of records) {
          if (record.type === 'errored') usePolling();
          if (record.type === 'unknown' || record.type === 'errored' || !record.relativePathComponents.length
            || (record.type === 'moved' && !record.relativePathMovedFrom?.length)) {
            pending = undefined;
            continue;
          }
          for (const components of [record.relativePathComponents, record.relativePathMovedFrom]) {
            const path = components?.join('/');
            if (path && isSourcePath(path)) pending?.add(path);
          }
        }
        if (!pending || pending.size) schedule();
      });
      await observer.observe(handle, { recursive: true });
      if (stopped) observer.disconnect();
    } catch { usePolling(); }
  }

  return {
    ready: start(),
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearInterval(poll);
      observer?.disconnect();
      window.removeEventListener('focus', checkVisible);
      document.removeEventListener('visibilitychange', checkVisible);
    },
  };
}
