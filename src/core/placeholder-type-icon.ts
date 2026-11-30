import type { PlaceholderField } from './placeholders.ts';

type TypeField = Pick<PlaceholderField, 'type' | 'date' | 'time'>;
// Shared SVG geometry for parameter labels, source widgets and Markdown badges.
export function placeholderTypeIcon(field: TypeField) {
  if (field.type === 'text') return { label: '文本', svg: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>' };
  if (field.type === 'number') return { label: '数字', svg: '<path d="M4 9h16M3 15h16M10 3 8 21M16 3l-2 18"/>' };
  if (!field.date) return { label: '时间', svg: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>' };
  const calendar = '<path d="M8 2v4M16 2v4M3 10h18"/><rect x="3" y="4" width="18" height="18" rx="2"/>';
  if (!field.time) return { label: '日期', svg: calendar + '<path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>' };
  return { label: '日期和时间', svg: '<path d="M16 2v4M8 2v4M21 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3M3 10h5"/><circle cx="16" cy="16" r="6"/><path d="M16 14v2l1 1"/>' };
}
