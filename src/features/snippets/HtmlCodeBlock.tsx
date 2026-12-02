import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Eye, RotateCcw } from 'snippet-manager/icons/ui';
import { LanguageIcon } from './LanguageIcon';
import { HtmlPreview, type HtmlPreviewHandle } from './HtmlPreview';
import { useFullscreenShortcut } from './useFullscreenShortcut';
import { MarkdownCodeCopyOverlay } from './MarkdownCodeCopyOverlay';
import { CodeWrapButton, useCodeWrapping, useStaticCodeWrapping } from './CodeWrapping';
import { FullscreenButton } from './FullscreenButton';
import { useFullscreenRange, useFullscreenBounds } from '../../app/WorkspaceFullscreen';

const noFiles: [] = [];
interface Props { index: number; code: string; language: string; sourceHtml: string; copyEnabled: boolean; copyVersion: unknown; onCopy(): Promise<boolean> }

export function HtmlCodeBlock({ index, code, language, sourceHtml, copyEnabled, copyVersion, onCopy }: Props) {
  const [preview, setPreview] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const { expanded, setExpanded } = useFullscreenRange(fullscreen);
  const [height, setHeight] = useState(160);
  const [sourceBody, setSourceBody] = useState<HTMLDivElement | null>(null);
  const [wrapping, toggleWrapping] = useCodeWrapping();
  useStaticCodeWrapping(sourceBody, wrapping, `${preview}:${code}`);
  const dialog = useRef<HTMLDialogElement>(null);
  const bounds = useFullscreenBounds(fullscreen, expanded ? undefined : dialog);
  const previewButton = useRef<HTMLButtonElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const runtime = useRef<HtmlPreviewHandle>(null);
  const entry = useMemo(() => ({ id: `markdown-html-${index}`, title: `代码块 ${index + 1}`, language, code }), [index, code, language]);

  function restore() {
    const element = dialog.current;
    if (!element || !fullscreen) return;
    if (element.matches(':popover-open')) element.hidePopover();
    if (element.matches(':modal')) element.close();
    element.setAttribute('open', '');
    setExpanded(false);
    setFullscreen(false);
    expandButton.current?.focus({ preventScroll: true });
  }
  function toggleFullscreen(expand = false) {
    if (!preview || !dialog.current || getComputedStyle(dialog.current).visibility !== 'visible') return;
    if (fullscreen && !expand) { restore(); return; }
    const nextExpanded = expand && !expanded;
    if (dialog.current.matches(':popover-open')) dialog.current.hidePopover();
    dialog.current.close();
    if (nextExpanded) { dialog.current.setAttribute('open', ''); dialog.current.showPopover(); }
    else dialog.current.showModal();
    setExpanded(nextExpanded);
    setFullscreen(true);
  }
  useFullscreenShortcut(toggleFullscreen, { enabled: preview, scope: dialog });
  useEffect(() => {
    if (!fullscreen) return;
    // Escape in the host document closes this dialog before an outer expanded editor.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('.settings-dialog:modal')) return;
      event.preventDefault(); event.stopImmediatePropagation(); restore();
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [fullscreen, expanded]);

  return <dialog ref={dialog} open popover="manual" style={bounds} className={`html-code-dialog ${fullscreen ? 'is-fullscreen' : ''}${expanded ? ' is-workspace-fullscreen' : ''}`} role={fullscreen ? 'dialog' : 'group'} aria-modal={fullscreen && !expanded || undefined} aria-label={`HTML 代码块 ${index + 1}`} onCancel={event => { event.preventDefault(); restore(); }}>
    <div className="preview-code-header html-block-header">
      <LanguageIcon language={language} size={14} />
      <span className="preview-code-language">{language}</span>
      <button ref={previewButton} type="button" className="html-block-preview-toggle" aria-pressed={preview} title={preview ? '关闭预览，查看代码' : '开启预览'} onClick={() => {
        if (preview && fullscreen) { restore(); previewButton.current?.focus({ preventScroll: true }); }
        setPreview(value => !value);
      }}><Eye size={13} />预览</button>
      <div className="html-block-actions">
        {preview && <button type="button" title="重新运行" aria-label={`重新运行代码块 ${index + 1}`} onClick={() => runtime.current?.rerun()}><RotateCcw size={14} /></button>}
        {preview && <FullscreenButton ref={expandButton} focused={fullscreen} expanded={expanded} className="html-block-expand" size={14} label={`全屏代码块 ${index + 1}`} restoreLabel={`退出代码块 ${index + 1} 全屏`} onToggle={toggleFullscreen} />}
        {!preview && <CodeWrapButton enabled={wrapping} onToggle={toggleWrapping} />}
        <button type="button" className="preview-copy" data-preview-copy={index} aria-label={`复制代码块 ${index + 1}`} title="复制代码"><Copy size={14} className="preview-copy-icon" /><Check size={14} className="preview-copy-check" /></button>
      </div>
    </div>
    <div ref={setSourceBody} className="preview-code-body html-block-source" hidden={preview} dangerouslySetInnerHTML={{ __html: sourceHtml }} />
    {sourceBody && <MarkdownCodeCopyOverlay host={sourceBody} enabled={copyEnabled && !preview} version={copyVersion} onCopy={onCopy} />}
    <div className="html-block-preview" hidden={!preview} style={{ height }}>
      <HtmlPreview ref={runtime} entry={entry} files={noFiles} standalone onHeight={setHeight} onEscape={restore} onToggleFullscreen={toggleFullscreen} />
    </div>
  </dialog>;
}
