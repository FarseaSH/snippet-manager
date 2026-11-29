import { expect, test, vi } from 'vitest';
import { readLocalSource, scanDirectory } from '../src/services/local-directory';
import type { DirectoryHandle } from '../src/services/sources';

type Entry = File | Map<string, Entry>;

function mockDirectory(entries: Map<string, Entry>, name = 'local'): DirectoryHandle {
  const handleFor = (entry: Entry, name: string) => entry instanceof File
    ? { kind: 'file' as const, name, getFile: async () => entry }
    : mockDirectory(entry, name);
  function getEntry(name: string, kind: 'file' | 'directory') {
    const entry = entries.get(name);
    if (!entry) throw new DOMException('missing', 'NotFoundError');
    const handle = handleFor(entry, name);
    if (handle.kind !== kind) throw new DOMException('different kind', 'TypeMismatchError');
    return handle;
  }
  return {
    name,
    kind: 'directory',
    async *values() { for (const [name, entry] of entries) yield handleFor(entry, name); },
    async getDirectoryHandle(name: string) { return getEntry(name, 'directory'); },
    async getFileHandle(name: string) { return getEntry(name, 'file'); },
  } as unknown as DirectoryHandle;
}

const makeFile = (value: string, name: string) => new File([value], name, { lastModified: 100 });
const read = async (handle: DirectoryHandle, previous?: Awaited<ReturnType<typeof readLocalSource>>, paths?: Set<string>) => {
  const signal = new AbortController().signal;
  const current = await scanDirectory(handle, signal, previous, paths);
  return readLocalSource(current.files, current.directories, signal, previous);
};

test('directory events re-read a changed file with identical metadata and keep unrelated files', async () => {
  const untouched = makeFile('other', 'other.md');
  const entries = new Map<string, Entry>([['edit.md', makeFile('first', 'edit.md')], ['other.md', untouched]]);
  const root = mockDirectory(entries);
  const previous = await read(root);
  const list = vi.spyOn(root, 'values');
  const otherText = vi.spyOn(untouched, 'text');
  entries.set('edit.md', makeFile('after', 'edit.md'));
  const next = await read(root, previous, new Set(['edit.md']));
  expect(next.snippets.find(item => item.path === 'edit.md')?.markdown).toBe('after');
  expect(next.localFiles?.get('other.md')).toBe(untouched);
  expect(list).not.toHaveBeenCalled();
  expect(otherText).not.toHaveBeenCalled();
});

test('directory moves replace the affected subtree and polling reuses an unchanged snapshot', async () => {
  const folder = new Map<string, Entry>([['code.md', makeFile('code', 'code.md')]]);
  const entries = new Map<string, Entry>([['before', folder]]);
  const root = mockDirectory(entries);
  const previous = await read(root);
  expect(await read(root, previous)).toBe(previous);
  entries.delete('before');
  entries.set('after', folder);
  const next = await read(root, previous, new Set(['before', 'after', 'after/code.md']));
  expect(next.directories).toEqual(['after']);
  expect(next.snippets).toEqual([{ path: 'after/code.md', markdown: 'code' }]);
});
