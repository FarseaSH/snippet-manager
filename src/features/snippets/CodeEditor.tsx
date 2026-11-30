import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import type { SubSnippet } from '../../core/types';
import { CodeCopyRegion } from './CodeCopyRegion';
import { useStaticCodeWrapping } from './CodeWrapping';
import { normalizePlaceholderDisplay, type MissingPlaceholder } from '../../core/placeholders';
import { missingPlaceholderHtml, selectedFallbackCode } from './missing-placeholder-dom';

export interface CodeEditorHandle { saveViewState(): () => void; focus?(): void; closeSearch?(): boolean }
interface Props { snippet: SubSnippet; ref?: Ref<CodeEditorHandle>; editable?: boolean; onChange?(value: string): void; ariaLabel?: string; invalid?: boolean; describedBy?: string; onCopy?(): Promise<boolean>; copyEnabled?: boolean; wrapping?: boolean; missingPlaceholders?: readonly MissingPlaceholder[] }
const touchQuery = '(max-width: 700px), (pointer: coarse)';
const noMissing: readonly MissingPlaceholder[] = [];

export function CodeEditor({ snippet, ref, editable = false, onChange, ariaLabel, invalid, describedBy, onCopy, copyEnabled = true, wrapping = false, missingPlaceholders = noMissing }: Props) {
  const display = useMemo(() => normalizePlaceholderDisplay(snippet.code, editable ? noMissing : missingPlaceholders), [snippet.code, missingPlaceholders, editable]);
  const [touch, setTouch] = useState(() => window.matchMedia(touchQuery).matches);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const hostRef = useRef<HTMLDivElement>(null);
  const fallbackRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<import('@codemirror/view').EditorView | null>(null);
  const runtimeRef = useRef<typeof import('./codemirror-runtime')>(undefined);
  const codeRef = useRef(display.code);
  const languageRef = useRef(snippet.language);
  const editableRef = useRef(editable);
  const onChangeRef = useRef(onChange);
  const wrappingRef = useRef(wrapping);
  const missingRef = useRef(display.missing);
  useLayoutEffect(() => { missingRef.current = display.missing; }, [display.missing]);
  const fallbackHtml = useMemo(() => touch || status === 'error' ? missingPlaceholderHtml(snippet.codeHtml, display.code, display.missing) : '', [touch, status, snippet.codeHtml, display]);
  useLayoutEffect(() => { wrappingRef.current = wrapping; if (editorRef.current) runtimeRef.current?.setWrapping(editorRef.current, wrapping); }, [wrapping, status]);
  useStaticCodeWrapping(fallbackRef, wrapping, fallbackHtml);
  const copyViewport = useCallback(() => touch || status === 'error' ? fallbackRef.current : editorRef.current?.scrollDOM, [touch, status]);
  useLayoutEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  useLayoutEffect(() => {
    const view = editorRef.current;
    const input = view?.contentDOM;
    if (!input) return;
    input.setAttribute('aria-label', ariaLabel || `${snippet.title}，只读代码编辑器`);
    input.setAttribute('aria-readonly', String(!editable));
    if (invalid !== undefined) input.setAttribute('aria-invalid', String(invalid)); else input.removeAttribute('aria-invalid');
    if (describedBy) input.setAttribute('aria-describedby', describedBy); else input.removeAttribute('aria-describedby');
    runtimeRef.current?.setEditable(view!, editable);
  }, [invalid, describedBy, status, ariaLabel, snippet.title, editable]);
  useLayoutEffect(() => { codeRef.current = display.code; }, [display.code]);
  useLayoutEffect(() => { languageRef.current = snippet.language; editableRef.current = editable; }, [snippet.language, editable]);
  useLayoutEffect(() => {
    if (editorRef.current) {
      runtimeRef.current?.replaceCode(editorRef.current, display.code);
      runtimeRef.current?.setMissingPlaceholders(editorRef.current, display.missing);
    }
  }, [display, status]);
  useEffect(() => {
    const view = editorRef.current;
    if (view) runtimeRef.current?.setLanguage(view, snippet.language).catch(() => {
      if (editorRef.current === view) runtimeRef.current?.setLanguage(view, 'text');
    });
  }, [snippet.language, status]);
  useImperativeHandle(ref, () => ({
    focus() { if (editorRef.current) editorRef.current.focus(); else textareaRef.current?.focus({ preventScroll: true }); },
    closeSearch() { return editorRef.current ? runtimeRef.current?.dismissSearch(editorRef.current) ?? false : false; },
    saveViewState() {
      const editor = editorRef.current;
      const restore = editor && runtimeRef.current?.saveViewState(editor);
      const fallback = fallbackRef.current;
      const top = fallback?.scrollTop ?? 0;
      const left = fallback?.scrollLeft ?? 0;
      const textarea = textareaRef.current;
      const selection = textarea && { start: textarea.selectionStart, end: textarea.selectionEnd, top: textarea.scrollTop, left: textarea.scrollLeft };
      return () => {
        if (editor && editorRef.current === editor) restore?.();
        if (fallback && fallbackRef.current === fallback) { fallback.scrollTop = top; fallback.scrollLeft = left; }
        if (textarea && selection && textareaRef.current === textarea) { textarea.setSelectionRange(selection.start, selection.end); textarea.scrollTop = selection.top; textarea.scrollLeft = selection.left; }
      };
    },
  }), []);

  useEffect(() => {
    const media = window.matchMedia(touchQuery);
    const update = () => setTouch(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (touch) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    setStatus('loading');
    import('./codemirror-runtime').then(async runtime => {
      if (cancelled || !hostRef.current) return;
      runtimeRef.current = runtime;
      const editor = runtime.createEditor(hostRef.current, codeRef.current, editableRef.current, value => {
        if (editableRef.current) onChangeRef.current?.(value);
      });
      editorRef.current = editor;
      runtime.setWrapping(editor, wrappingRef.current);
      runtime.setMissingPlaceholders(editor, editableRef.current ? noMissing : missingRef.current);
      const observer = new ResizeObserver(() => editor.requestMeasure());
      observer.observe(hostRef.current);
      dispose = () => { if (editorRef.current === editor) editorRef.current = null; observer.disconnect(); runtime.destroyEditor(editor); };
      await runtime.setLanguage(editor, languageRef.current).catch(() => runtime.setLanguage(editor, 'text'));
      if (!cancelled) setStatus('ready');
    }).catch(() => { dispose?.(); dispose = undefined; if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; dispose?.(); };
  }, [touch]);

  if ((touch || status === 'error') && editable) return <textarea ref={textareaRef} wrap={wrapping ? 'soft' : 'off'} className="transform-textarea" aria-label={ariaLabel} aria-invalid={invalid} aria-describedby={describedBy} value={snippet.code} onChange={event => onChange?.(event.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" />;
  const content = touch || status === 'error' ? <div className="code-fallback highlighted-code" ref={fallbackRef} role={ariaLabel ? 'textbox' : undefined} aria-label={ariaLabel} aria-readonly={ariaLabel ? true : undefined} aria-multiline={ariaLabel ? true : undefined} onCopy={event => {
    if (!missingPlaceholders.length) return;
    const body = fallbackRef.current?.querySelector<HTMLElement>('.code-source code');
    const text = body ? selectedFallbackCode(body, document.getSelection()) : undefined;
    if (text === undefined) return;
    event.preventDefault(); event.clipboardData.setData('text/plain', text);
  }}>
    <div className="code-content">
      <div className="line-numbers" aria-hidden="true">{display.code.split('\n').map((_, index) => <span key={index}>{index + 1}</span>)}</div>
      <div className="code-source" dangerouslySetInnerHTML={{ __html: fallbackHtml }} />
    </div>
  </div> : <div className="code-editor highlighted-code" data-state={status}>
    <div className="editor-host" ref={hostRef} />
    {status === 'loading' && <div className="editor-loading" role="status">正在加载代码编辑器…</div>}
  </div>;
  if (editable) return content;
  return <CodeCopyRegion enabled={!editable && copyEnabled && Boolean(onCopy)} ready={touch || status !== 'loading'} content={snippet.code} viewport={copyViewport} onCopy={onCopy}>{content}</CodeCopyRegion>;
}
