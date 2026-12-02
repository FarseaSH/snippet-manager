import type { Ref } from 'react';
import { Maximize2, Minimize2 } from 'snippet-manager/icons/ui';
import { copyModifierName, isCopyModifier, syncCopyModifier, useCopyModifier } from './useCopyModifier';

interface Props {
  focused: boolean;
  expanded: boolean;
  onToggle(expand: boolean): void;
  label?: string;
  restoreLabel?: string;
  controls?: string;
  className?: string;
  size?: number;
  ref?: Ref<HTMLButtonElement>;
}

export function FullscreenButton({ focused, expanded, onToggle, label = '展开代码', restoreLabel = '恢复正文', controls, className = 'icon-button code-expand', size = 16, ref }: Props) {
  const modified = useCopyModifier();
  const action = modified ? expanded ? '缩回正文区域' : '扩大全屏' : focused ? restoreLabel : label;
  const minimize = modified ? expanded : focused;
  return <button ref={ref} type="button" className={`${className} fullscreen-button${modified ? ' is-expanded-action' : ''}`} aria-label={action}
    title={modified ? `${action}（${copyModifierName()} + 单击）` : `${action}（Ctrl+Shift+F${focused ? ' / Esc' : ''}；${copyModifierName()} + 单击切换范围）`}
    aria-keyshortcuts="Control+Shift+F Meta+Shift+F" aria-pressed={focused} aria-controls={controls}
    onPointerEnter={syncCopyModifier} onClick={event => { event.stopPropagation(); syncCopyModifier(event); onToggle(isCopyModifier(event)); }}>
    {minimize ? <Minimize2 size={size} aria-hidden="true" /> : <Maximize2 size={size} aria-hidden="true" />}
  </button>;
}
