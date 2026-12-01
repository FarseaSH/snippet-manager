import { describe, expect, it } from 'vitest';
import { defaultSourceConfig, restoreSourceConfigs } from '../src/core/source-config';

const configured = defaultSourceConfig('./source/version.json', '/manager/', 'https://example.com')!;

describe('configured default code source', () => {
  it('starts empty without a default URL and preserves manually added sources', () => {
    expect(defaultSourceConfig('', '/', 'https://example.com')).toBeUndefined();
    expect(defaultSourceConfig(undefined, '/', 'https://example.com')).toBeUndefined();
    expect(restoreSourceConfigs([])).toEqual([]);
    expect(restoreSourceConfigs([{ id: 'local-1', kind: 'local', name: 'Library', directoryName: 'snippets' }])).toHaveLength(1);
  });
  it('resolves relative addresses under the deployment base and accepts external sources', () => {
    expect(configured).toEqual({ id: 'published', kind: 'network', url: 'https://example.com/manager/source/version.json', name: '' });
    expect(defaultSourceConfig('https://snippets.example.org/source/version.json', '/manager/', 'https://example.com')?.kind).toBe('network');
    expect(() => defaultSourceConfig('javascript:alert(1)', '/', 'https://example.com')).toThrow();
  });
  it('keeps the configured source when storage is empty, corrupt, or missing its entry', () => {
    for (const stored of [null, {}, 'bad', [], [null, { id: 'invalid' }]]) {
      expect(restoreSourceConfigs(stored, configured)).toEqual([configured]);
    }
  });
  it('restores a custom default name but resets it when the configured URL changes', () => {
    const saved = [{ ...configured, name: 'My collection' }];
    expect(restoreSourceConfigs(saved, configured)[0].name).toBe('My collection');
    const updated = { ...configured, url: 'https://other.example.com/version.json' };
    expect(restoreSourceConfigs(saved, updated)[0]).toEqual(updated);
  });
  it('does not recreate a previously stored default when deployment disables it', () => {
    const custom = { id: 'web-custom', kind: 'network', url: 'https://other.example.com/version.json', name: 'Other' };
    expect(restoreSourceConfigs([configured, custom])).toEqual([custom]);
  });
  it('ignores invalid entries and duplicate addresses without dropping valid sources', () => {
    const entries = [null, { id: 'bad', kind: 'network', url: 'file:///tmp', name: 'Bad' },
      { ...configured, id: 'duplicate' }, { id: 'local-1', kind: 'local', name: 'Local' },
      { id: 'local-1', kind: 'local', name: 'Duplicate' }];
    expect(restoreSourceConfigs(entries, configured).map(value => value.id)).toEqual(['published', 'local-1']);
  });
});
