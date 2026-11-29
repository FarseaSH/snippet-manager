import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseSnippet, validateMetadata } from './parse.ts';
import { pagePath, compareNames } from '../../src/core/paths.ts';
import { buildFolders, toSearchEntry } from '../../src/core/catalog.ts';
import type { Diagnostic, Library, SearchEntry, Snippet } from '../../src/core/types.ts';

export interface ContentBuild { library: Library; search: SearchEntry[]; diagnostics: Diagnostic[]; assets: Map<string, Buffer> }
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex').slice(0, 16);

export async function readLibrary(root: string, base = '/'): Promise<ContentBuild> {
  const diagnostics: Diagnostic[] = [];
  const files = new Map<string, Buffer>();
  const directories = [''];
  async function scan(relative: string) {
    let entries;
    try { entries = await fs.readdir(path.join(root, relative), { withFileTypes: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !relative) return; throw error; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { directories.push(child); await scan(child); }
      else if (entry.isFile()) {
        try { files.set(child, await fs.readFile(path.join(root, child))); }
        catch (error) { diagnostics.push({ level: 'error', path: child, message: `无法读取文件：${(error as Error).message}` }); }
      }
    }
  }
  await scan('');
  const snippets: Snippet[] = [];
  const validPaths = new Set<string>();
  for (const [file, bytes] of files) {
    if (!/\.md$/i.test(file)) continue;
    try {
      validateMetadata(bytes.toString('utf8'));
      validPaths.add(file);
    } catch (error) { diagnostics.push({ level: 'error', path: file, message: (error as Error).message }); }
  }
  const assets = new Map<string, Buffer>();
  const snippetLinks: { file: string; target: string; url: string }[] = [];
  const seenWarnings = new Set<string>();
  const warn = (file: string, message: string) => {
    const key = `${file}:${message}`;
    if (!seenWarnings.has(key)) { seenWarnings.add(key); diagnostics.push({ level: 'warning', path: file, message }); }
  };
  for (const file of validPaths) {
    const resolve = (url: string, kind: 'link' | 'image') => {
      if (!url || /^[a-z][a-z\d+.-]*:/i.test(url) || url.startsWith('/') || url.startsWith('#')) return url;
      const suffixAt = url.search(/[?#]/);
      const pathname = suffixAt < 0 ? url : url.slice(0, suffixAt);
      const suffix = suffixAt < 0 ? '' : url.slice(suffixAt);
      let decoded;
      try { decoded = decodeURIComponent(pathname); } catch { warn(file, `链接编码无效：${url}`); return url; }
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), decoded));
      if (target === '..' || target.startsWith('../')) { warn(file, `本地目标超出 snippets/：${url}`); return url; }
      if (kind === 'link' && /\.md$/i.test(target)) {
        snippetLinks.push({ file, target, url });
        return base + pagePath(target).slice(1) + suffix;
      }
      const bytes = files.get(target);
      if (!bytes) { warn(file, `本地资源不存在：${url}`); return url; }
      const destination = `content-assets/${hash(bytes)}${path.posix.extname(target).toLowerCase()}`;
      assets.set(destination, bytes);
      return base + destination + suffix;
    };
    try { snippets.push(await parseSnippet(files.get(file)!.toString('utf8'), file, diagnostics, resolve)); }
    catch (error) { diagnostics.push({ level: 'error', path: file, message: (error as Error).message }); }
  }
  const actualPaths = new Set(snippets.map(snippet => snippet.path));
  for (const { file, target, url } of snippetLinks) if (!actualPaths.has(target)) warn(file, `Snippet 链接目标不存在或已跳过：${url}`);
  snippets.sort(compareNames);
  const library: Library = { version: '', folders: buildFolders(directories, snippets, files.get('_folders.yml')?.toString('utf8'), warn), snippets };
  library.version = hash(JSON.stringify(library) + [...assets.keys()].join(','));
  const search = snippets.map(toSearchEntry);
  return { library, search, diagnostics, assets };
}
