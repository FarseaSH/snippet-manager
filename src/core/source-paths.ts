// Source paths are always relative to their library root.
export function isSourcePath(path: string): boolean {
  return !path.includes('\\') && !/[\u0000-\u001f\u007f]/.test(path)
    && path.split('/').every(part => part && !part.startsWith('.'));
}

export function resolveSourcePath(file: string, reference: string) {
  if (!reference || /^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(reference)) return;
  const suffixAt = reference.search(/[?#]/);
  const pathname = suffixAt < 0 ? reference : reference.slice(0, suffixAt);
  const suffix = suffixAt < 0 ? '' : reference.slice(suffixAt);
  try {
    const target = file.split('/').slice(0, -1);
    for (const part of decodeURIComponent(pathname).split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') { if (!target.length) return; target.pop(); }
      else target.push(part);
    }
    const path = target.join('/');
    if (isSourcePath(path)) return { path, suffix };
  } catch { /* Invalid percent encoding. */ }
}
