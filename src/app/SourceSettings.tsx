import { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeOff, Folder, LoaderCircle, Plus, RotateCcw, Trash2 } from 'snippet-manager/icons/ui';
import { networkAddress, type DirectoryHandle } from '../services/sources';
import type { useSources } from './useSources';

type LocalSelection = { kind: 'native'; handle: DirectoryHandle; name: string } | { kind: 'files'; files: File[]; name: string };

export function SourceSettings({ sources, focusAdd = false }: { sources: ReturnType<typeof useSources>; focusAdd?: boolean }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(focusAdd);
  const [mode, setMode] = useState<'local' | 'network'>('local');
  const [selection, setSelection] = useState<LocalSelection>();
  const [directoryPath, setDirectoryPath] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ id: string; kind: 'local' | 'network' }>();
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const directoryInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const localInput = useRef<HTMLInputElement>(null);
  const modeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  let validAddress = false;
  try { validAddress = /^https?:\/\/\S+$/i.test(url.trim()) && Boolean(networkAddress(url)); } catch { /* Incomplete addresses keep Add disabled. */ }
  const directorySelected = Boolean(selection && directoryPath === selection.name);
  const needsDirectoryAccess = mode === 'local' && Boolean(directoryPath.trim()) && !directorySelected;
  const canAdd = !busy && !choosing && (mode === 'local' ? directorySelected : validAddress);
  useEffect(() => {
    if (focusAdd) { setExpanded(true); localInput.current?.focus(); }
  }, [focusAdd]);
  useEffect(() => {
    if (!pending) return;
    const state = sources.states[pending.id];
    if (!state || state.busy || state.catalog?.indexing) return;
    setBusy(false);
    setPending(undefined);
    if (state.error) {
      setError(state.error);
      // Failed initial additions can be retried without leaving duplicate sources.
      sources.remove(pending.id);
      return;
    }
    if (pending.kind === 'network') setUrl('');
    else { setSelection(undefined); setDirectoryPath(''); }
    if (panel.current?.contains(document.activeElement)) addButton.current?.focus();
    setExpanded(false);
  }, [pending, sources.states]);

  function changeMode(next: 'local' | 'network') { setMode(next); setError(''); }

  async function choose() {
    if (busy || choosing) return;
    setError('');
    if (!sources.nativePicker) {
      directoryInput.current?.click();
      return;
    }
    setChoosing(true);
    try {
      const handle = await sources.chooseDirectory();
      if (handle) { setSelection({ kind: 'native', handle, name: handle.name }); setDirectoryPath(handle.name); }
    }
    catch (reason) {
      if ((reason as Error).name !== 'AbortError') setError((reason as Error).message);
    } finally { setChoosing(false); }
  }

  async function add() {
    if (!canAdd) return;
    setError(''); setBusy(true);
    try {
      const entry = mode === 'network' ? await sources.addNetwork(url.trim())
        : selection?.kind === 'native' ? sources.addDirectory(selection.handle)
        : selection?.kind === 'files' ? sources.importDirectory(selection.files) : undefined;
      if (entry) setPending({ id: entry.id, kind: mode });
      else setBusy(false);
    } catch (reason) { setError((reason as Error).message); setBusy(false); }
  }

  return <section className="source-settings" aria-label="代码源">
    <div className="source-settings-heading"><h2>代码源</h2><button ref={addButton} className="source-settings-icon source-add-toggle" type="button" title={expanded ? '收起添加代码源' : '添加代码源'} aria-label="添加代码源" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(value => !value)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /><path className="source-add-toggle-vertical" d="M12 5v14" /></svg></button></div>
    <div id={panelId} className={`source-add-panel${expanded ? ' is-open' : ''}`} inert={!expanded} aria-hidden={!expanded}>
      <div className="source-add-clip"><div ref={panel} className="source-add-content" aria-busy={busy}>
        <form className="source-add-fields source-add-layout" onSubmit={event => { event.preventDefault(); void add(); }}>
        <div className="source-mode-switch" data-mode={mode} role="tablist" aria-label="代码源类型">{(['local', 'network'] as const).map((value, index) => <button key={value} ref={node => { modeButtons.current[index] = node; }} type="button" role="tab" id={`${panelId}-${value}`} aria-controls={`${panelId}-fields`} aria-selected={mode === value} tabIndex={mode === value ? 0 : -1} disabled={busy || choosing} onClick={() => changeMode(value)} onKeyDown={event => {
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : ['ArrowLeft', 'ArrowRight'].includes(event.key) ? 1 - index : undefined;
          if (next === undefined) return;
          event.preventDefault(); changeMode(next === 0 ? 'local' : 'network'); modeButtons.current[next]?.focus();
        }}>{value === 'local' ? '本地' : '网络'}</button>)}</div>
        <div className="source-add-input" id={`${panelId}-fields`} role="tabpanel" aria-labelledby={`${panelId}-${mode}`}>
              {mode === 'local' ? <div className="source-directory-field">
                <input ref={localInput} id={`${panelId}-directory`} aria-label="本地文件夹" aria-describedby={needsDirectoryAccess ? `${panelId}-directory-hint` : undefined} type="text" value={directoryPath} placeholder="输入文件夹路径或点击图标选择" disabled={busy || choosing} onChange={event => { setDirectoryPath(event.target.value); setError(''); }} />
                <button className="source-settings-icon" type="button" title="选择本地文件夹" aria-label="选择本地文件夹" disabled={busy || choosing} onClick={() => void choose()}>{choosing ? <LoaderCircle size={16} className="source-add-spinner" aria-hidden="true" /> : <Folder size={16} aria-hidden="true" />}</button>
              </div> : <input id={`${panelId}-address`} aria-label="网络源清单地址" type="url" required placeholder="https://…/source/version.json" value={url} disabled={busy} onChange={event => setUrl(event.target.value)} />}
        </div>
              <button className="source-add-submit" type="submit" disabled={!canAdd}>{busy ? <LoaderCircle size={14} className="source-add-spinner" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}添加</button>
            <input ref={element => { directoryInput.current = element; element?.setAttribute('webkitdirectory', ''); }} type="file" hidden onChange={event => {
              setError('');
              const files = Array.from(event.currentTarget.files ?? []);
              const name = files[0]?.webkitRelativePath.split('/')[0];
              if (name) { setSelection({ kind: 'files', files, name }); setDirectoryPath(name); }
              event.currentTarget.value = '';
            }} />
        </form>
        {needsDirectoryAccess && <p id={`${panelId}-directory-hint`} className="source-directory-hint">请点击文件夹图标选择并授权此目录。</p>}
        {error && <p className="source-add-error" role="alert">{error}</p>}
      </div></div>
    </div>
    <ul>{sources.configs.map(config => {
      const state = sources.states[config.id];
      const hidden = sources.hiddenSources.has(config.id);
      const address = sources.sourceAddress(config);
      const name = sources.composed.library.folders.children.find(folder => folder.path === config.id)?.name;
      return <li key={config.id}>
        <small><span>{config.kind === 'network' ? '网络' : '本地'}{state?.catalog ? ` · ${state.catalog.root.count} 个片段` : ''}</span>{address && <><span aria-hidden="true">·</span><span className="source-address" title={address}>{address}</span></>}</small>
        <div>
          {config.id === 'published' ? <strong>{name}</strong> : <input key={config.name} aria-label={`代码源名称：${name}`} defaultValue={config.name} placeholder={name} onBlur={event => {
            const value = event.target.value.trim();
            if (value !== config.name && (value || config.kind === 'network')) sources.rename(config.id, value);
          }} />}
        </div>
        <div className="source-settings-actions">
          {(config.kind === 'network' || sources.nativePicker) && <button className="source-settings-icon" type="button" title={state?.error === '需要重新授权' ? '重新授权' : '刷新'} aria-label={state?.error === '需要重新授权' ? '重新授权' : '刷新'} disabled={state?.busy} onClick={() => void sources.refresh(config, { interactive: true })}><RotateCcw size={16} aria-hidden="true" /></button>}
          <button className="source-settings-icon" type="button" title={hidden ? '显示代码源' : '隐藏代码源'} aria-label={hidden ? '显示代码源' : '隐藏代码源'} aria-pressed={!hidden} onClick={() => sources.setVisible(config.id, hidden)}>{hidden ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button>
          {config.id !== 'published' && <button className="source-settings-icon" type="button" title="移除" aria-label="移除" onClick={() => sources.remove(config.id)}><Trash2 size={16} aria-hidden="true" /></button>}
        </div>
        {state?.error && <p role="status">{state.cached ? '已保留缓存。' : ''}{state.error}</p>}
      </li>;
    })}</ul>
  </section>;
}
