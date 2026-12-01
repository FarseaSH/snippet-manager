import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

let readNetworkSource: typeof import('../src/services/sources')['readNetworkSource'];
beforeAll(async () => {
  vi.stubGlobal('location', { origin: 'https://manager.example.com' });
  ({ readNetworkSource } = await import('../src/services/sources'));
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => vi.unstubAllGlobals());

const url = 'https://snippets.example.com/source/version.json';
const signal = () => new AbortController().signal;
function reply(body: string, type: string, address = url) {
  const response = new Response(body, { headers: { 'Content-Type': type } });
  Object.defineProperty(response, 'url', { value: address });
  return response;
}

it('explains HTML fallback pages instead of exposing the JSON syntax error', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply('<!doctype html><html></html>', 'text/html')));
  await expect(readNetworkSource(url, undefined, signal())).rejects.toThrow('该地址返回网页');
});
it('explains malformed JSON even if the server labels it as JSON', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply('<html>', 'application/json')));
  await expect(readNetworkSource(url, undefined, signal())).rejects.toThrow('不是有效的 JSON');
});
it('provides a readable connection failure', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(readNetworkSource(url, undefined, signal())).rejects.toThrow('检查清单地址和网络连接');
});
it('keeps HTTP status information in a readable error', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
  await expect(readNetworkSource(url, undefined, signal())).rejects.toThrow('HTTP 404');
});
it('loads a valid external source without requiring a particular JSON content type', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(reply(JSON.stringify({ schemaVersion: 1, name: 'My snippets', version: '1', bundle: 'snippets.json' }), 'text/plain'))
    .mockResolvedValueOnce(reply(JSON.stringify({ version: '1', snippets: [], assets: {} }), 'application/json', new URL('snippets.json', url).href)));
  await expect(readNetworkSource(url, undefined, signal())).resolves.toMatchObject({ name: 'My snippets', files: { version: '1' } });
});
