import { placeholderTypeIcon } from '../../core/placeholder-type-icon';
export { placeholderTypeIcon } from '../../core/placeholder-type-icon';

export function typeIconElement(field: Parameters<typeof placeholderTypeIcon>[0], size = 13) {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) icon.setAttribute(key, value);
  icon.innerHTML = placeholderTypeIcon(field).svg;
  return icon;
}
