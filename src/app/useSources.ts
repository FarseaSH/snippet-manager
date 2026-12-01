import { useEffect, useMemo, useRef, useState } from 'react';
import { validateMetadata, parseSnippet } from '../../scripts/content/parse';
import { buildFolders, toSearchEntry } from '../core/catalog';
import { pagePath } from '../core/paths';
import { isSourcePath, resolveSourcePath } from '../core/source-paths';
import type { Folder, SearchEntry, Snippet } from '../core/types';
import { networkAddress, readNetworkSource, readSources, saveSources, sourceStorage, type DirectoryHandle, type SourceConfig, type SourceFiles } from '../services/sources';

import { readLocalSource, scanDirectory } from '../services/local-directory';
import { watchDirectory } from '../services/watch-directory';
import { readPreference, savePreference } from '../services/clipboard';

const hiddenSourcesKey = `snippet-manager:hidden-sources:${import.meta.env.BASE_URL}`;

function readHiddenSources() {
  try {
    const stored: unknown = JSON.parse(readPreference(hiddenSourcesKey) ?? '[]');
    return new Set<string>(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
  } catch { return new Set<string>(); }
}

interface Catalog { files: SourceFiles; root: Folder; snippets: Snippet[]; search: SearchEntry[]; indexing: boolean; skipped: number }
interface SourceState { catalog?: Catalog; busy?: boolean; error?: string; networkName?: string; cached?: boolean }
interface RefreshOptions {
  interactive?: boolean;
  imported?: Map<string, File>;
  automatic?: boolean;
  paths?: ReadonlySet<string>;
  replace?: boolean;
}
const readMode = { mode: 'read' } as const;
const picker = () => (window as Window & { showDirectoryPicker?: (options: typeof readMode) => Promise<DirectoryHandle> }).showDirectoryPicker;
const pause = () => new Promise(resolve => setTimeout(resolve, 0));

function catalogFor(config: SourceConfig, files: SourceFiles, { provisional, cache }: {
  provisional?: boolean;
  cache?: ReadonlyMap<string, Snippet>;
} = {}): Catalog {
  const directories = new Set(['', ...files.directories ?? []]);
  const snippets: Snippet[] = [];
  let skipped = 0;
  for (const item of files.snippets) {
    try {
      const previous = cache?.get(`${config.id}/${item.path}`);
      const { name, tags, type } = provisional
        ? { name: item.path.split('/').at(-1)!.replace(/\.md$/i, ''), tags: [], type: 'code' as const }
        : previous?.raw === item.markdown ? previous : validateMetadata(item.markdown);
      let folder = item.path.slice(0, Math.max(0, item.path.lastIndexOf('/')));
      snippets.push({ path: item.path, folder, raw: item.markdown, name, tags, type, mainDescription: '', descriptionHtml: '', descriptionText: '', summary: '', subSnippets: [] });
      while (folder) { directories.add(folder); folder = folder.slice(0, Math.max(0, folder.lastIndexOf('/'))); }
    } catch { skipped++; }
  }
  const root = buildFolders([...directories], snippets, files.folderConfig, () => {});
  function qualify(folder: Folder) {
    folder.path = folder.path ? `${config.id}/${folder.path}` : config.id;
    folder.snippets = folder.snippets.map(path => `${config.id}/${path}`);
    folder.children.forEach(qualify);
  }
  qualify(root);
  for (const snippet of snippets) {
    snippet.path = `${config.id}/${snippet.path}`;
    snippet.folder = snippet.folder ? `${config.id}/${snippet.folder}` : config.id;
  }
  return { files, root, snippets, search: snippets.map(toSearchEntry), indexing: Boolean(snippets.length), skipped };
}

export function useSources(enabled: boolean) {
  const [configs, setConfigs] = useState<SourceConfig[]>(() => enabled ? readSources() : []);
  const [hiddenSources, setHiddenSources] = useState(() => enabled ? readHiddenSources() : new Set<string>());
  const [states, setStates] = useState<Record<string, SourceState>>({});
  const current = useRef<Record<string, SourceState>>({});
  const configured = useRef(configs);
  const handles = useRef(new Map<string, DirectoryHandle>());
  const active = useRef(new Map<string, AbortController>());
  const watchers = useRef(new Map<string, ReturnType<typeof watchDirectory>>());
  const indexed = useRef(new Map<string, Map<string, Snippet>>());

  useEffect(() => {
    if (enabled) savePreference(hiddenSourcesKey, JSON.stringify([...hiddenSources]));
  }, [enabled, hiddenSources]);

  function update(id: string, state: SourceState) {
    current.current = { ...current.current, [id]: state };
    setStates(current.current);
  }

  function configure(next: SourceConfig[]) {
    configured.current = next;
    saveSources(next);
    setConfigs(next);
  }

  function setVisible(id: string, visible: boolean) {
    setHiddenSources(previous => {
      const next = new Set(previous);
      if (visible) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function stopWatching(id: string) {
    watchers.current.get(id)?.stop();
    watchers.current.delete(id);
  }

  async function refresh(config: SourceConfig, { interactive, imported, automatic, paths, replace }: RefreshOptions = {}) {
    active.current.get(config.id)?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    active.current.set(config.id, controller);
    const before = current.current[config.id];
    let state: SourceState = { ...before, error: undefined };
    if (!automatic) update(config.id, { ...state, busy: true });
    try {
      let files: SourceFiles;
      if (config.kind === 'network') {
        let previous = state.catalog?.files;
        if (!previous) {
          const cached = await sourceStorage<{ files: SourceFiles; name: string; url?: string }>(`network:${config.id}`).catch(() => undefined);
          signal.throwIfAborted();
          const legacyAddress = new URL(`${import.meta.env.BASE_URL}source/version.json`, location.origin).href;
          if (cached && (cached.url === config.url || (!cached.url && (config.id !== 'published' || config.url === legacyAddress)))) {
            previous = cached.files;
            state = { ...state, catalog: catalogFor(config, previous), networkName: cached.name, cached: true };
            update(config.id, { ...state, busy: true });
          }
        }
        try {
          const result = await readNetworkSource(config.url, previous, signal);
          signal.throwIfAborted();
          if (result.files !== previous || result.name !== state.networkName) void sourceStorage(`network:${config.id}`, { ...result, url: config.url }).catch(() => {});
          files = result.files;
          state = { ...state, networkName: result.name, cached: false };
        } catch (error) {
          if (!previous) throw error;
          files = previous;
          state = { ...state, cached: true, error: (error as Error).message };
        }
      } else {
        const handle = imported ? undefined : handles.current.get(config.id) ?? await sourceStorage<DirectoryHandle>(`local:${config.id}`).catch(() => undefined);
        signal.throwIfAborted();
        const previous = replace ? undefined : state.catalog?.files;
        let selected: { files: Map<string, File>; directories: string[] };
        if (imported) selected = { files: imported, directories: [] };
        else if (handle) {
          const permission = interactive ? await handle.requestPermission(readMode) : await handle.queryPermission(readMode);
          signal.throwIfAborted();
          if (permission !== 'granted') {
            stopWatching(config.id);
            throw new Error('需要重新授权');
          }
          handles.current.set(config.id, handle);
          if (!watchers.current.has(config.id)) {
            const watcher = watchDirectory(handle, () => active.current.has(config.id), changed =>
              refresh(config, { automatic: true, paths: changed }));
            watchers.current.set(config.id, watcher);
          }
          await watchers.current.get(config.id)!.ready;
          signal.throwIfAborted();
          try {
            selected = await scanDirectory(handle, signal, previous, paths);
          } catch (error) {
            signal.throwIfAborted();
            if (!paths) throw error;
            selected = await scanDirectory(handle, signal, previous);
          }
        } else throw new Error('请选择原文件夹');
        if (!previous) {
          const listing: SourceFiles = {
            version: '',
            snippets: [...selected.files.keys()].filter(path => /\.md$/i.test(path)).map(path => ({ path, markdown: '' })),
            assets: {},
            localFiles: selected.files,
            directories: selected.directories,
          };
          signal.throwIfAborted();
          update(config.id, { ...state, busy: true, catalog: catalogFor(config, listing, { provisional: true }) });
        }
        files = await readLocalSource(selected.files, selected.directories, signal, previous);
      }
      signal.throwIfAborted();
      if (automatic && files === before?.catalog?.files && !before?.catalog?.indexing && !before?.error) return;
      const previous = indexed.current.get(config.id);
      const catalog = files === state.catalog?.files ? state.catalog : catalogFor(config, files, { cache: previous });
      state = { ...state, catalog, busy: false };
      if (!automatic || !before?.catalog || !catalog.indexing) update(config.id, state);
      if (!catalog.indexing) return;
      await pause();
      const cache = new Map<string, Snippet>();
      const snippets: Snippet[] = [];
      let skipped = catalog.skipped;
      let deadline = performance.now() + 12;
      for (const item of catalog.snippets) {
        signal.throwIfAborted();
        const existing = previous?.get(item.path);
        try {
          const snippet = existing?.raw === item.raw ? existing : await parseSnippet(item.raw, item.path, [], undefined, false);
          snippets.push(snippet);
          cache.set(item.path, snippet);
        } catch { skipped++; }
        if (performance.now() > deadline) { await pause(); deadline = performance.now() + 12; }
      }
      signal.throwIfAborted();
      indexed.current.set(config.id, cache);
      const library = skipped === catalog.skipped ? catalog : catalogFor(config, {
        ...files, snippets: files.snippets.filter(item => cache.has(`${config.id}/${item.path}`)),
      }, { cache });
      update(config.id, { ...state, catalog: { ...library, files, snippets, search: snippets.map(toSearchEntry), indexing: false, skipped } });
    } catch (error) {
      if (!signal.aborted) update(config.id, { ...state, busy: false, error: (error as Error).message });
    } finally {
      if (active.current.get(config.id) === controller) active.current.delete(config.id);
    }
  }

  useEffect(() => {
    if (!enabled) return;
    for (const config of configured.current) void refresh(config);
    const online = () => { for (const config of configured.current) if (config.kind === 'network') void refresh(config); };
    window.addEventListener('online', online);
    const controllers = active.current;
    const localWatchers = watchers.current;
    return () => {
      window.removeEventListener('online', online);
      for (const controller of controllers.values()) controller.abort();
      for (const watcher of localWatchers.values()) watcher.stop();
      localWatchers.clear();
    };
  }, [enabled]);

  async function addNetwork(input: string) {
    const url = networkAddress(input);
    if (configured.current.some(value => value.kind === 'network' && value.url === url)) throw new Error('已添加此代码源');
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
    const id = `web-${Array.from(new Uint8Array(hash).slice(0, 16), value => value.toString(16).padStart(2, '0')).join('')}`;
    const config: SourceConfig = { id, kind: 'network', url, name: '' };
    if (configured.current.some(value => value.id === id)) return;
    configure([...configured.current, config]);
    void refresh(config);
    return config;
  }

  async function chooseDirectory() {
    const choose = picker();
    if (!choose) return;
    return choose.call(window, readMode);
  }

  function addDirectory(handle: DirectoryHandle) {
    const entry = { id: crypto.randomUUID(), kind: 'local' as const, name: handle.name, directoryName: handle.name };
    handles.current.set(entry.id, handle);
    void sourceStorage(`local:${entry.id}`, handle).catch(() => {});
    configure([...configured.current, entry]);
    void refresh(entry);
    return entry;
  }

  function importDirectory(items: FileList | readonly File[], config?: SourceConfig) {
    const name = items[0]?.webkitRelativePath.split('/')[0];
    if (!name) return;
    const files = new Map<string, File>();
    for (const file of items) {
      const path = file.webkitRelativePath.split('/').slice(1).join('/');
      if (isSourcePath(path)) files.set(path, file);
    }
    const entry = config ?? { id: crypto.randomUUID(), kind: 'local' as const, name, directoryName: name };
    if (!config) configure([...configured.current, entry]);
    stopWatching(entry.id);
    if (config) {
      handles.current.delete(entry.id);
      void sourceStorage(`local:${entry.id}`, undefined).catch(() => {});
    }
    void refresh(entry, { imported: files, replace: Boolean(config) });
    return entry;
  }

  function remove(id: string) {
    if (id === 'published') return;
    setVisible(id, true);
    active.current.get(id)?.abort();
    stopWatching(id);
    handles.current.delete(id);
    indexed.current.delete(id);
    const remaining = { ...current.current };
    delete remaining[id];
    current.current = remaining;
    setStates(remaining);
    configure(configured.current.filter(config => config.id !== id));
    void sourceStorage(`local:${id}`, undefined).catch(() => {});
    void sourceStorage(`network:${id}`, undefined).catch(() => {});
  }

  const composed = useMemo(() => {
    const children = configs.map(config => {
      const state = states[config.id];
      const catalog = state?.catalog;
      const name = config.name || state?.networkName || (config.kind === 'network' ? new URL(config.url).hostname : '');
      const status = state?.busy ? '正在读取' : state?.error ? (state.cached ? '使用缓存 · 更新失败' : state.error) : catalog?.indexing ? '正在索引' : catalog?.skipped ? `跳过 ${catalog.skipped} 个文件` : undefined;
      return { ...(catalog?.root ?? { path: config.id, children: [], snippets: [], count: 0 }), name, source: true, status };
    });
    const snippets = configs.flatMap(config => states[config.id]?.catalog?.snippets ?? []);
    const search = configs.flatMap(config => states[config.id]?.catalog?.search ?? []);
    const versions = configs.map(config => states[config.id]?.catalog?.files.version ?? '');
    return { library: { version: versions.join('/'), snippets, folders: { name: '全部片段', path: '', children, snippets: [], count: snippets.length } }, search };
  }, [configs, states]);

  function rename(id: string, name: string) {
    configure(configured.current.map(config => config.id === id ? { ...config, name } : config));
  }

  function sourceAddress(config: SourceConfig) {
    if (config.kind === 'network') return config.url;
    const directory = config.directoryName ?? handles.current.get(config.id)?.name ?? config.name;
    return directory ? `/.../${directory}` : '';
  }

  return { composed, configs, states, hiddenSources, setVisible, sourceAddress, addNetwork, chooseDirectory, addDirectory, importDirectory, nativePicker: Boolean(picker()), refresh, remove, rename };
}

interface RenderedSourceSnippet {
  path: string;
  raw: string;
  files: SourceFiles;
  references: Set<string>;
  urls: Map<string, string>;
  snippet?: Snippet;
  error?: string;
}

export function useSourceSnippet(selected: Snippet | undefined, files: SourceFiles | undefined) {
  const [result, setResult] = useState<RenderedSourceSnippet>();
  const latest = useRef<RenderedSourceSnippet | undefined>(undefined);
  const path = selected?.path;
  const raw = selected?.raw;
  useEffect(() => {
    if (!path || raw === undefined || !files) return;
    const slash = path.indexOf('/');
    const source = path.slice(0, slash);
    const localPath = path.slice(slash + 1);
    const previous = latest.current;
    const previousLocal = previous?.files.localFiles;
    const local = files.localFiles;
    if (previous?.snippet && previous.path === path && previous.raw === raw && previousLocal && local
      && (raw || local.get(localPath) === previousLocal.get(localPath))
      && [...previous.references].every(target => local.get(target) === previousLocal.get(target))) return;

    const paths = new Set(files.snippets.map(item => item.path));
    const references = new Set<string>();
    const urls = new Map<string, string>();
    let disposed = false;
    let committed = false;
    function commit(value: Pick<RenderedSourceSnippet, 'snippet' | 'error'>) {
      if (disposed || !path || raw === undefined || !files) return;
      committed = true;
      latest.current = { path, raw, files, references, urls, ...value };
      setResult(latest.current);
    }
    const markdown = raw || files.localFiles?.get(localPath)?.text() || '';
    void Promise.resolve(markdown).then(text => parseSnippet(text, path, [], (reference, kind) => {
      if (disposed) return '';
      const target = resolveSourcePath(localPath, reference);
      if (!target) {
        if (reference.startsWith('#')) return reference;
        // Local documents do not automatically request remote images.
        if (/^https?:\/\//i.test(reference) && (!files.localFiles || kind === 'link')) return reference;
        if (kind === 'link' && /^mailto:/i.test(reference)) return reference;
        return '';
      }
      references.add(target.path);
      if (kind === 'link' && paths.has(target.path)) return import.meta.env.BASE_URL + pagePath(`${source}/${target.path}`).slice(1) + target.suffix;
      const asset = Object.hasOwn(files.assets, target.path) ? files.assets[target.path] : undefined;
      if (asset && files.assetBase) return new URL(asset, files.assetBase).href + target.suffix;
      const file = files.localFiles?.get(target.path);
      if (!file || !/\.(?:avif|gif|jpe?g|png|svg|webp|pdf)$/i.test(target.path)) return '';
      if (!urls.has(target.path)) urls.set(target.path, URL.createObjectURL(file));
      return urls.get(target.path)! + target.suffix;
    })).then(snippet => commit({ snippet })).catch(error => commit({ error: (error as Error).message }));
    return () => {
      disposed = true;
      if (!committed) for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [path, raw, files]);
  useEffect(() => () => {
    if (result) for (const url of result.urls.values()) URL.revokeObjectURL(url);
  }, [result]);
  return result?.path === path ? result : undefined;
}
