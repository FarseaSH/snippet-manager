import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';
import type { SourceBundle, SourceManifest } from '../src/core/types';

const run = promisify(execFile);

test('publishes raw Markdown and referenced assets at fixed latest-source addresses', async () => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'snippet-source-'));
  try {
    const input = path.join(temporary, 'input');
    const output = path.join(temporary, 'source');
    await fs.cp('tests/fixtures/library', input, { recursive: true });
    await fs.writeFile(path.join(input, 'unreferenced.png'), 'unused');
    async function publish() {
      await run(process.execPath, ['--import', 'tsx', 'scripts/export-source.ts', input, output, 'Example']);
      const manifest = JSON.parse(await fs.readFile(path.join(output, 'version.json'), 'utf8')) as SourceManifest;
      const bundle = JSON.parse(await fs.readFile(path.join(output, manifest.bundle), 'utf8')) as SourceBundle;
      expect(manifest).toMatchObject({ schemaVersion: 1, bundle: 'snippets.json', name: 'Example', version: bundle.version });
      return bundle;
    }
    const first = await publish();
    expect(Object.keys(first.assets)).toEqual(['guides/assets/workflow.svg']);
    expect(await fs.readFile(path.join(output, first.assets['guides/assets/workflow.svg']))).toEqual(await fs.readFile(path.join(input, 'guides/assets/workflow.svg')));
    const file = 'git/branch.md';
    const original = await fs.readFile(path.join(input, file), 'utf8');
    expect(first.snippets.find(snippet => snippet.path === file)).toEqual({ path: file, markdown: original });
    expect((await publish()).version).toBe(first.version);
    await fs.writeFile(path.join(input, file), original + '\nUpdated example.\n');
    const updated = await publish();
    expect(updated.version).not.toBe(first.version);
    expect(updated.snippets.find(snippet => snippet.path === file)?.markdown).toContain('Updated example.');
    expect((await fs.readdir(output)).sort()).toEqual(['assets', 'snippets.json', 'version.json']);
  } finally { await fs.rm(temporary, { recursive: true, force: true }); }
});
