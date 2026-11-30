import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'snippet-manager/icons/ui';

export function SettingsDialog({ children, close }: { children: ReactNode; close(): void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);
  const headingId = useId();
  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  function outside(clientX: number, clientY: number) {
    const rect = dialogRef.current!.getBoundingClientRect();
    return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
  }
  return <dialog ref={dialogRef} className="settings-dialog" aria-labelledby={headingId} onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => {
    event.stopPropagation();
    if (event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')].filter(node => node.getClientRects().length && !node.closest('[inert]'));
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }} onPointerDown={event => {
    backdropPress.current = event.target === event.currentTarget && outside(event.clientX, event.clientY);
  }} onClick={event => {
    if (backdropPress.current && event.target === event.currentTarget && outside(event.clientX, event.clientY)) close();
    backdropPress.current = false;
  }}>
    <header className="settings-dialog-heading"><h1 id={headingId}>设置</h1><button type="button" className="settings-dialog-close" title="关闭设置（Esc）" aria-label="关闭设置" autoFocus onClick={close}><X size={20} aria-hidden="true" /></button></header>
    <div className="settings-dialog-body">{children}</div>
  </dialog>;
}
