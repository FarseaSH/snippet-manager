import { missingPlaceholderSegments, type MissingPlaceholder } from '../../core/placeholders';
import { placeholderTypeIcon, typeIconElement } from './placeholder-type-icon';

export function missingPlaceholderElement(field: MissingPlaceholder) {
  const badge = document.createElement('span');
  badge.className = 'missing-placeholder';
  badge.dataset.placeholderName = field.name;
  badge.title = `未填写的${placeholderTypeIcon(field).label}参数：${field.name}`;
  const label = document.createElement('span');
  label.className = 'missing-placeholder-label';
  label.append(typeIconElement(field), document.createTextNode(field.name));
  badge.append(label);
  return badge;
}

function plainCodeHtml(code: string) {
  const pre = document.createElement('pre');
  const body = pre.appendChild(document.createElement('code'));
  code.split('\n').forEach((line, index) => {
    if (index) body.append('\n');
    const span = document.createElement('span');
    span.className = 'line'; span.textContent = line; body.append(span);
  });
  return pre.outerHTML;
}

export function missingPlaceholderHtml(html: string, code: string, missing: readonly MissingPlaceholder[]) {
  const base = html || plainCodeHtml(code);
  if (!missing.length) return base;
  const template = document.createElement('template');
  template.innerHTML = base;
  let body = template.content.querySelector('code');
  if (body?.textContent !== code) {
    template.innerHTML = plainCodeHtml(code);
    body = template.content.querySelector('code')!;
  }
  const nodes: { node: Text; from: number; to: number }[] = [];
  const walker = document.createTreeWalker(body!, NodeFilter.SHOW_TEXT);
  let offset = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    nodes.push({ node, from: offset, to: offset + node.length }); offset += node.length;
  }
  // Work backwards so earlier offsets remain valid even inside a shared token.
  for (const part of missingPlaceholderSegments(code, missing).reverse()) {
    const start = nodes.find(node => node.from <= part.from && node.to > part.from);
    const end = nodes.find(node => node.from < part.to && node.to >= part.to);
    if (!start || !end) continue;
    const range = document.createRange();
    range.setStart(start.node, part.from - start.from);
    range.setEnd(end.node, part.to - end.from);
    const badge = part.label ? missingPlaceholderElement(part) : document.createElement('span');
    badge.dataset.missingPlaceholder = '';
    badge.dataset.placeholderGroup = part.group;
    const raw = document.createElement('span');
    raw.className = 'missing-placeholder-raw';
    raw.append(range.extractContents()); badge.append(raw);
    range.insertNode(badge);
  }
  return template.innerHTML;
}

export function selectedFallbackCode(body: HTMLElement, selection: Selection | null): string | undefined {
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
  const range = selection.getRangeAt(0).cloneRange();
  if (!body.contains(range.startContainer) || !body.contains(range.endContainer)) return;
  const markerAt = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest('[data-missing-placeholder]');
  const start = markerAt(range.startContainer), end = markerAt(range.endContainer);
  const peers = (marker: Element) => marker.hasAttribute('data-placeholder-group')
    ? Array.from(body.querySelectorAll('[data-placeholder-group]')).filter(node => node.getAttribute('data-placeholder-group') === marker.getAttribute('data-placeholder-group')) : [marker];
  if (start) range.setStartBefore(peers(start)[0] ?? start);
  if (end) range.setEndAfter(peers(end).at(-1) ?? end);
  const fragment = range.cloneContents();
  fragment.querySelectorAll('.missing-placeholder-label').forEach(node => node.remove());
  return fragment.textContent ?? '';
}

export function sourceTextWithoutBadges(node: HTMLElement) {
  if (!node.querySelector('.missing-placeholder-label')) return node.textContent ?? '';
  const clone = node.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.missing-placeholder-label').forEach(label => label.remove());
  return clone.textContent ?? '';
}
