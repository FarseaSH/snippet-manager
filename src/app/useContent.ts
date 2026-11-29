import { useCallback, useEffect, useState } from 'react';
import { PAGES_SOURCE } from '../core/paths';
import { useSources } from './useSources';
import { loadLibrary } from '../services/library';
import type { Library, SearchEntry } from '../core/types';

export function useContent() {
  const sources = useSources(PAGES_SOURCE);
  const [data, setData] = useState<{ library: Library; search: SearchEntry[] }>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    if (PAGES_SOURCE) return;
    const controller = new AbortController();
    setError('');
    loadLibrary(controller.signal).then(setData).catch(reason => { if (!controller.signal.aborted) setError((reason as Error).message); });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    if (!PAGES_SOURCE && import.meta.hot) {
      import.meta.hot.on('content:updated', retry);
      return () => import.meta.hot?.off('content:updated', retry);
    }
  }, [retry]);
  return { data: PAGES_SOURCE ? sources.composed : data, error, retry, sources };
}
