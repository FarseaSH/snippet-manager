import type { SourceBundle, SourceManifest } from '../core/types';
import { isSourcePath } from '../core/source-paths';

export interface DirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
}

export type SourceConfig =
  | { id: string; kind: 'network'; url: string; name: string }
  | { id: string; kind: 'local'; name: string; directoryName?: string };

export interface SourceFiles extends SourceBundle {
  assetBase?: string;
  localFiles?: Map<string, File>;
  directories?: string[];
}

const scope = import.meta.env.BASE_URL;
const defaultSource: SourceConfig = { id: 'published', kind: 'network', url: new URL(`${scope}source/version.json`, location.origin).href, name: '' };
const settingsKey = `snippet-manager:sources:${scope}`;

export function readSources(): SourceConfig[] {
  try { return [defaultSource, ...JSON.parse(localStorage.getItem(settingsKey) || '[]')]; }
  catch { return [defaultSource]; }
}

export function saveSources(configs: SourceConfig[]) {
  try { localStorage.setItem(settingsKey, JSON.stringify(configs.filter(config => config.id !== defaultSource.id))); }
  catch { /* Sources remain available for the current session. */ }
}

function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('snippet-manager-sources', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('sources');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('来源存储暂不可用'));
  });
}

export async function sourceStorage<T>(key: string, ...change: [value: unknown] | []): Promise<T | undefined> {
  const database = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction('sources', change.length ? 'readwrite' : 'readonly');
      const store = tx.objectStore('sources');
      const id = `${scope}:${key}`;
      const request = !change.length ? store.get(id) : change[0] === undefined ? store.delete(id) : store.put(change[0], id);
      tx.oncomplete = () => resolve(request.result as T | undefined);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally { database.close(); }
}

export function networkAddress(value: string) {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('请输入 HTTPS 清单地址');
  if (url.username || url.password) throw new Error('清单地址不能包含凭据');
  url.hash = '';
  return url.href;
}

function bundleAddress(value: string, base: string) {
  const root = new URL('.', base);
  const url = new URL(value, root);
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname) || url.username || url.password) throw new Error('源文件地址必须位于清单目录内');
  return url;
}

async function fetchJson(url: string | URL, signal: AbortSignal) {
  const response = await fetch(url, { cache: 'no-cache', credentials: 'omit', signal });
  if (!response.ok) throw new Error(`读取失败（${response.status}）`);
  return { data: await response.json(), url: response.url };
}

export async function readNetworkSource(url: string, previous: SourceFiles | undefined, signal: AbortSignal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetchJson(url, signal);
    const manifest = response.data as SourceManifest;
    if (manifest?.schemaVersion !== 1 || typeof manifest.name !== 'string' || !manifest.name.trim()
      || typeof manifest.version !== 'string' || !manifest.version || typeof manifest.bundle !== 'string') throw new Error('无法识别代码源清单格式');
    const address = bundleAddress(manifest.bundle, response.url);
    if (previous?.version === manifest.version && previous.assetBase === address.href) return { files: previous, name: manifest.name };
    const result = await fetchJson(address, signal);
    bundleAddress(result.url, response.url);
    const bundle = result.data as SourceBundle;
    if (!bundle || bundle.version !== manifest.version) continue;
    if (!Array.isArray(bundle.snippets) || (bundle.folderConfig !== undefined && typeof bundle.folderConfig !== 'string')
      || !bundle.assets || typeof bundle.assets !== 'object' || Array.isArray(bundle.assets)) throw new Error('无法识别代码源数据包格式');
    const paths = new Set<string>();
    for (const item of bundle.snippets) {
      if (typeof item?.path !== 'string' || !isSourcePath(item.path) || !/\.md$/i.test(item.path) || typeof item.markdown !== 'string' || paths.has(item.path)) throw new Error('数据包包含无效或重复的片段路径');
      paths.add(item.path);
    }
    for (const [path, asset] of Object.entries(bundle.assets)) {
      if (!isSourcePath(path) || typeof asset !== 'string') throw new Error('数据包包含无效的附件地址');
      bundleAddress(asset, result.url);
    }
    return { files: { ...bundle, assetBase: result.url }, name: manifest.name };
  }
  throw new Error('内容版本正在更新，请稍后重试');
}
