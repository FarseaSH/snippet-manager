import type { Element, Root, RootContent } from 'hast';
import { missingPlaceholderSegments, type MissingPlaceholder } from './placeholders.ts';
import { placeholderTypeIcon } from './placeholder-type-icon.ts';

type Part = MissingPlaceholder & { label: boolean; group: string };
const text = (value: string): RootContent => ({ type: 'text', value });
const element = (tagName: string, properties: Element['properties'], children: RootContent[] = []): Element => ({ type: 'element', tagName, properties, children: children as Element['children'] });

function badge(field: Part, raw: string, label: boolean): Element {
  const icon = placeholderTypeIcon(field);
  // Parse only our own fixed SVG geometry; variable names and source remain text nodes.
  const shapes = [...icon.svg.matchAll(/<(path|circle|rect)\s+([^>]+)\/>/g)].map(([, tag, attributes]) => element(tag, Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))));
  return element('span', { ...(label ? { className: ['missing-placeholder'], dataPlaceholderName: field.name, title: `未填写的${icon.label}参数：${field.name}` } : {}), dataMissingPlaceholder: '', dataPlaceholderGroup: field.group }, [
    ...(label ? [element('span', { className: ['missing-placeholder-label'] }, [element('svg', { width: '13', height: '13', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', ariaHidden: 'true' }, shapes), text(field.name)])] : []),
    element('span', { className: ['missing-placeholder-raw'], ariaHidden: 'true' }, [text(raw)]),
  ]);
}

export function markdownPlaceholderMarkers(code: string, missing: readonly MissingPlaceholder[]) {
  let prefix = 'SMUNFILLEDPARAMETER';
  while (code.includes(prefix)) prefix += 'X';
  const markers = new Map<string, { field: Part; raw: string }>();
  const parts = missingPlaceholderSegments(code, missing);
  let masked = '', position = 0;
  parts.forEach((part, index) => {
    const key = `${prefix}${index}END`;
    markers.set(key, { field: part, raw: code.slice(part.from, part.to) });
    masked += code.slice(position, part.from) + key;
    position = part.to;
  });
  masked += code.slice(position);
  const pattern = new RegExp(`${prefix}\\d+END`, 'g');

  function decode(value: string) {
    let result = '', from = 0;
    const ranges: Part[] = [];
    for (const match of value.matchAll(pattern)) {
      const entry = markers.get(match[0]);
      if (!entry) continue;
      result += value.slice(from, match.index);
      ranges.push({ ...entry.field, from: result.length, to: result.length + entry.raw.length });
      result += entry.raw;
      from = match.index + match[0].length;
    }
    return { code: result + value.slice(from), ranges };
  }

  function decorateCode(root: Root, ranges: readonly Part[]) {
    let offset = 0;
    function visit(parent: Root | Element) {
      const next: RootContent[] = [];
      for (const child of parent.children) {
        if (child.type === 'element') { visit(child); next.push(child); continue; }
        if (child.type !== 'text') { next.push(child); continue; }
        const start = offset; offset += child.value.length;
        let from = 0;
        for (const field of ranges) {
          const left = Math.max(field.from, start), right = Math.min(field.to, offset);
          if (left >= right) continue;
          if (left > start + from) next.push(text(child.value.slice(from, left - start)));
          next.push(badge(field, child.value.slice(left - start, right - start), field.label && left === field.from));
          from = right - start;
        }
        if (from < child.value.length) next.push(text(child.value.slice(from)));
      }
      parent.children = next as Element['children'];
    }
    visit(root);
  }

  function decorateText(root: Root) {
    function visit(parent: Root | Element) {
      const next: RootContent[] = [];
      for (const child of parent.children) {
        if (child.type === 'element') { visit(child); next.push(child); continue; }
        if (child.type !== 'text') { next.push(child); continue; }
        let from = 0;
        for (const match of child.value.matchAll(pattern)) {
          const entry = markers.get(match[0]);
          if (!entry) continue;
          next.push(text(child.value.slice(from, match.index)), badge(entry.field, entry.raw, entry.field.label));
          from = match.index + match[0].length;
        }
        if (from < child.value.length) next.push(text(child.value.slice(from)));
      }
      parent.children = next as Element['children'];
    }
    visit(root);
  }
  return { masked, decode, decorateCode, decorateText };
}
