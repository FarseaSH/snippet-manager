import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'snippet-manager/icons/ui';
import type { Folder } from '../../core/types';
import { FolderIcon } from './FolderIcon';

const loadPicker = () => import('./FolderIconPicker');
const Picker = lazy(loadPicker);

export function FolderIconButton({ folder }: { folder: Folder }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const openOnPress = useRef(false);
  function close(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) return;
    const popup = panel.current!;
    popup.showPopover();
    function place() {
      const anchor = trigger.current?.getBoundingClientRect();
      const viewport = trigger.current?.closest('.folder-tree-scroll')?.getBoundingClientRect();
      if (!anchor || !viewport || anchor.bottom < viewport.top || anchor.top > viewport.bottom || trigger.current?.closest('[inert]')) { close(); return; }
      const below = innerHeight - anchor.bottom - 16;
      const above = anchor.top - 16;
      const flip = below < 300 && above > below;
      popup.style.maxHeight = `${Math.min(480, innerHeight - 16, Math.max(120, flip ? above : below))}px`;
      const rect = popup.getBoundingClientRect();
      popup.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - rect.width - 8))}px`;
      popup.style.top = `${Math.max(8, flip ? anchor.top - rect.height - 8 : Math.min(anchor.bottom + 8, innerHeight - rect.height - 8))}px`;
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(popup);
    const scroller = trigger.current!.closest('.folder-tree-scroll');
    if (scroller) observer.observe(scroller);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      if (popup.matches(':popover-open')) popup.hidePopover();
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopImmediatePropagation(); close(true);
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [open]);

  return <>
    <button ref={trigger} type="button" className="folder-icon-trigger" title={`设置 ${folder.name} 图标`} aria-label={`设置 ${folder.name} 图标`} aria-haspopup="dialog" aria-expanded={open} onPointerEnter={() => void loadPicker()} onPointerDown={() => { openOnPress.current = open; }} onClick={event => setOpen(event.detail ? !openOnPress.current : !open)}>
      <FolderIcon path={folder.path} icon={folder.icon} source={folder.source} />
    </button>
    {open && createPortal(<div ref={panel} popover="auto" className="folder-icon-popover" role="dialog" aria-label={`设置 ${folder.name} 图标`} onToggle={event => { if (event.newState === 'closed') setOpen(false); }}>
      <div className="folder-icon-popover-heading"><FolderIcon path={folder.path} icon={folder.icon} source={folder.source} size={22} /><strong>{folder.name}</strong><button type="button" className="folder-icon-close" aria-label="关闭图标选择" onClick={() => close(true)}><X size={16} /></button></div>
      <Suspense fallback={<div className="folder-icon-loading" role="status">正在加载图标…</div>}><Picker folder={folder} /></Suspense>
    </div>, document.body)}
  </>;
}
