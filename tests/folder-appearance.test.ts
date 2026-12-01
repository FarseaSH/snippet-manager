import { describe, expect, it } from 'vitest';
import { isFolderAppearance, isSingleEmoji } from '../src/core/folder-appearance';

describe('folder appearance values', () => {
  it('accepts supported icons and colors, and rejects corrupted stored values', () => {
    expect(isFolderAppearance({ type: 'icon', name: 'book-open', color: '#2563eb' })).toBe(true);
    expect(isFolderAppearance({ type: 'icon', name: '<script>', color: '#2563eb' })).toBe(false);
    expect(isFolderAppearance({ type: 'icon', name: 'folder', color: 'url(example)' })).toBe(false);
    expect(isFolderAppearance(null)).toBe(false);
    expect(isFolderAppearance({ type: 'language', language: 'python' })).toBe(true);
    for (const language of ['csharp', 'powershell', 'sql']) {
      expect(isFolderAppearance({ type: 'language', language })).toBe(true);
    }
    expect(isFolderAppearance({ type: 'language', language: 'unknown' })).toBe(false);
  });
  it('treats complete emoji sequences as one choice', () => {
    for (const value of ['📚', '❤️', '🇨🇳', '👨‍👩‍👧‍👦', '👍🏽', '1️⃣']) {
      expect(isSingleEmoji(value), value).toBe(true);
      expect(isFolderAppearance({ type: 'emoji', value })).toBe(true);
    }
    for (const value of ['', 'hello', '1', '📚🚀', 'a📚']) expect(isSingleEmoji(value), value).toBe(false);
  });
});
