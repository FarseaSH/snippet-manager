import { isSourcePath } from '../core/source-paths';
import type { SourceBundle } from '../core/types';
import type { DirectoryHandle, SourceFiles } from './sources';

interface DirectorySnapshot {
  files: Map<string, File>;
  directories: Set<string>;
}

function hasAffectedParent(path: string, paths: ReadonlySet<string>): boolean {
  while (path.includes('/')) {
    path = path.slice(0, path.lastIndexOf('/'));
    if (paths.has(path)) return true;
  }
  return false;
}

async function scan(
  directory: FileSystemDirectoryHandle,
  parent: string,
  snapshot: DirectorySnapshot,
  signal: AbortSignal,
  previous?: Map<string, File>,
) {
  for await (const entry of directory.values()) {
    signal.throwIfAborted();
    const path = parent ? `${parent}/${entry.name}` : entry.name;
    if (!isSourcePath(path)) continue;
    if (entry.kind === 'directory') {
      snapshot.directories.add(path);
      await scan(entry, path, snapshot, signal, previous);
      continue;
    }
    const file = await entry.getFile();
    const old = previous?.get(path);
    snapshot.files.set(path, old && old.lastModified === file.lastModified && old.size === file.size ? old : file);
  }
}

async function rescanPath(root: DirectoryHandle, path: string, snapshot: DirectorySnapshot, signal: AbortSignal) {
  const segments = path.split('/');
  const name = segments.pop()!;
  let parent: FileSystemDirectoryHandle = root;
  try {
    for (const segment of segments) {
      signal.throwIfAborted();
      parent = await parent.getDirectoryHandle(segment);
    }
  } catch (error) {
    if (['NotFoundError', 'TypeMismatchError'].includes((error as Error).name)) return;
    throw error;
  }

  try {
    // An explicit change notification can mean new bytes even with unchanged metadata.
    const entry = await parent.getFileHandle(name);
    snapshot.files.set(path, await entry.getFile());
    return;
  } catch (error) {
    if ((error as Error).name === 'TypeMismatchError') {
      const directory = await parent.getDirectoryHandle(name);
      snapshot.directories.add(path);
      await scan(directory, path, snapshot, signal);
    } else if ((error as Error).name !== 'NotFoundError') throw error;
  }
}

export async function scanDirectory(root: DirectoryHandle, signal: AbortSignal, previous?: SourceFiles, paths?: ReadonlySet<string>) {
  const snapshot: DirectorySnapshot = { files: new Map(), directories: new Set() };
  if (paths && previous?.localFiles) {
    const roots = [...paths].filter(path => !hasAffectedParent(path, paths));
    const touches = (path: string) => paths.has(path) || hasAffectedParent(path, paths);
    snapshot.files = new Map([...previous.localFiles].filter(([path]) => !touches(path)));
    snapshot.directories = new Set(previous.directories?.filter(path => !touches(path)));
    for (const path of roots) {
      signal.throwIfAborted();
      await rescanPath(root, path, snapshot, signal);
    }
  } else {
    await scan(root, '', snapshot, signal, previous?.localFiles);
  }
  return { files: snapshot.files, directories: [...snapshot.directories] };
}

export async function readLocalSource(files: Map<string, File>, directories: string[], signal: AbortSignal, previous?: SourceFiles): Promise<SourceFiles> {
  const previousFiles = previous?.localFiles;
  const previousDirectories = new Set(previous?.directories);
  if (previous && previousFiles && directories.length === previousDirectories.size && files.size === previousFiles.size
    && [...files].every(([path, file]) => previousFiles.get(path) === file)
    && directories.every(path => previousDirectories.has(path))) return previous;

  const raw = new Map(previous?.snippets.map(item => [item.path, item]));
  const snippets: SourceBundle['snippets'] = [];
  for (const [path, file] of files) {
    signal.throwIfAborted();
    if (!/\.md$/i.test(path)) continue;
    const old = previousFiles?.get(path) === file ? raw.get(path) : undefined;
    snippets.push(old ?? { path, markdown: await file.text() });
  }
  const config = files.get('_folders.yml');
  const folderConfig = config === previousFiles?.get('_folders.yml') ? previous?.folderConfig : await config?.text();
  signal.throwIfAborted();
  return { version: crypto.randomUUID(), snippets, assets: {}, folderConfig, localFiles: files, directories };
}
