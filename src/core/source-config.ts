export type SourceConfig =
  | { id: string; kind: 'network'; url: string; name: string }
  | { id: string; kind: 'local'; name: string; directoryName?: string };

export function networkAddress(value: string) {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('请输入 HTTPS 清单地址');
  if (url.username || url.password) throw new Error('清单地址不能包含凭据');
  url.hash = '';
  return url.href;
}

export function defaultSourceConfig(address: string | undefined, base: string, origin: string): SourceConfig | undefined {
  if (!address?.trim()) return;
  return { id: 'published', kind: 'network', url: networkAddress(new URL(address.trim(), new URL(base, origin)).href), name: '' };
}

export function restoreSourceConfigs(stored: unknown, defaultSource?: SourceConfig): SourceConfig[] {
  const entries = Array.isArray(stored) ? stored : [];
  const savedDefault = entries.find(value => value?.id === 'published' && value.kind === 'network' && value.url === (defaultSource?.kind === 'network' ? defaultSource.url : undefined));
  const configs: SourceConfig[] = defaultSource ? [{ ...defaultSource, name: typeof savedDefault?.name === 'string' ? savedDefault.name : '' }] : [];
  const ids = new Set(configs.map(value => value.id));
  const urls = new Set(configs.flatMap(value => value.kind === 'network' ? [value.url] : []));
  for (const value of entries) {
    if (!value || typeof value.id !== 'string' || !value.id || value.id === 'published' || ids.has(value.id) || typeof value.name !== 'string') continue;
    if (value.kind === 'local') {
      configs.push({ id: value.id, kind: 'local', name: value.name, ...(typeof value.directoryName === 'string' ? { directoryName: value.directoryName } : {}) });
    } else if (value.kind === 'network' && typeof value.url === 'string') {
      try {
        const url = networkAddress(value.url);
        if (urls.has(url)) continue;
        configs.push({ id: value.id, kind: 'network', url, name: value.name });
        urls.add(url);
      } catch { continue; }
    } else continue;
    ids.add(value.id);
  }
  return configs;
}
