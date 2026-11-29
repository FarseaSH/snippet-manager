import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { RootContent } from 'mdast';
import { validateMetadata } from './content/parse.ts';
import { isSourcePath, resolveSourcePath } from '../src/core/source-paths.ts';
import type { SourceBundle, SourceManifest } from '../src/core/types.ts';

const [input, output, name] = process.argv.slice(2);
if (!input || !output || !name?.trim()) throw new Error('用法：npm run export:source -- <内容目录> <输出目录> <代码源名称>');
const content = path.resolve(input);
const destination = path.resolve(output);
if (destination === content || destination.startsWith(content + path.sep)) throw new Error('输出目录必须位于内容目录之外');
const fingerprint = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const markdown = unified().use(remarkParse).use(remarkGfm);
const files = new Set<string>();
const snippets: SourceBundle['snippets'] = [];
const references = new Set<string>();
const assets: Record<string, string> = {};
let folderConfig: string | undefined;

async function scan(directory = '') {
  const entries = await fs.readdir(path.join(content, directory), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const relative = directory ? `${directory}/${entry.name}` : entry.name;
    if (!isSourcePath(relative)) continue;
    if (entry.isDirectory()) await scan(relative);
    if (entry.isFile()) files.add(relative);
  }
}

function collectReferences(file: string, nodes: RootContent[]) {
  for (const node of nodes) {
    if ('url' in node) {
      const target = resolveSourcePath(file, node.url);
      if (target && /\.(?:avif|gif|jpe?g|png|svg|webp|pdf)$/i.test(target.path)) references.add(target.path);
    }
    if (node.type === 'code' && /^(?:md|markdown)$/i.test(node.lang ?? '')) collectReferences(file, markdown.parse(node.value).children);
    if ('children' in node) collectReferences(file, node.children as RootContent[]);
  }
}

await scan();
for (const file of files) {
  if (file === '_folders.yml') { folderConfig = await fs.readFile(path.join(content, file), 'utf8'); continue; }
  if (!/\.md$/i.test(file)) continue;
  const raw = await fs.readFile(path.join(content, file), 'utf8');
  try {
    const { body } = validateMetadata(raw);
    snippets.push({ path: file, markdown: raw });
    collectReferences(file, markdown.parse(body).children);
  } catch (error) {
    console.warn(`[source] 跳过 ${file}：${(error as Error).message}`);
  }
}
if (!snippets.length) throw new Error('没有可发布的片段');
await fs.mkdir(destination, { recursive: true });
for (const file of [...references].sort()) {
  if (!files.has(file)) continue;
  const bytes = await fs.readFile(path.join(content, file));
  const address = `assets/${fingerprint(bytes)}${path.extname(file).toLowerCase()}`;
  await fs.mkdir(path.join(destination, 'assets'), { recursive: true });
  await fs.writeFile(path.join(destination, address), bytes);
  Object.defineProperty(assets, file, { value: address, enumerable: true });
}
const data = { snippets, folderConfig, assets };
const version = fingerprint(JSON.stringify(data));
const bundle: SourceBundle = { version, ...data };
const manifest: SourceManifest = { schemaVersion: 1, name: name.trim(), version, bundle: 'snippets.json' };
await fs.writeFile(path.join(destination, manifest.bundle), JSON.stringify(bundle));
await fs.writeFile(path.join(destination, 'version.json'), JSON.stringify(manifest));
console.log(`[source] 已导出 ${snippets.length} 个片段和 ${Object.keys(assets).length} 个附件`);
