import { useEffect, useRef, useState } from 'react';
import type { SourceConfig } from '../services/sources';
import type { useSources } from './useSources';

export function SourceSettings({ sources, focusAdd = false }: { sources: ReturnType<typeof useSources>; focusAdd?: boolean }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const directoryInput = useRef<HTMLInputElement>(null);
  const replacement = useRef<SourceConfig | undefined>(undefined);
  const addButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (focusAdd) addButton.current?.focus(); }, [focusAdd]);

  async function choose(config?: SourceConfig) {
    setError('');
    if (!sources.nativePicker) {
      replacement.current = config;
      directoryInput.current?.click();
      return;
    }
    try { await sources.selectDirectory(config); }
    catch (reason) {
      if ((reason as Error).name !== 'AbortError') setError((reason as Error).message);
    }
  }

  return <section className="source-settings" aria-label="代码源">
    <h2>代码源</h2>
    <button ref={addButton} className="primary-button" type="button" onClick={() => void choose()}>选择本地文件夹</button>
    <input ref={element => { directoryInput.current = element; element?.setAttribute('webkitdirectory', ''); }} type="file" hidden onChange={event => {
      if (event.currentTarget.files) sources.importDirectory(event.currentTarget.files, replacement.current);
      event.currentTarget.value = '';
    }} />
    <form onSubmit={async event => {
      event.preventDefault();
      setError('');
      try { await sources.addNetwork(url); setUrl(''); }
      catch (reason) { setError((reason as Error).message); }
    }}>
      <label htmlFor="source-address">网络源清单地址</label>
      <div><input id="source-address" type="url" required placeholder="https://…/source/version.json" value={url} onChange={event => setUrl(event.target.value)} /><button type="submit">添加网络源</button></div>
    </form>
    {error && <p role="alert">{error}</p>}
    <ul>{sources.configs.map(config => {
      const state = sources.states[config.id];
      const name = sources.composed.library.folders.children.find(folder => folder.path === config.id)?.name;
      return <li key={config.id}>
        <div>
          {config.id === 'published' ? <strong>{name}</strong> : <input key={config.name} aria-label={`代码源名称：${name}`} defaultValue={config.name} placeholder={name} onBlur={event => {
            const value = event.target.value.trim();
            if (value !== config.name && (value || config.kind === 'network')) sources.rename(config.id, value);
          }} />}
          <small>{config.kind === 'network' ? '网络' : '本地'}{state?.catalog ? ` · ${state.catalog.root.count} 个片段` : ''}</small>
        </div>
        <div className="source-settings-actions">
          {config.kind === 'local' && <button type="button" onClick={() => void choose(config)}>重新选择</button>}
          {(config.kind === 'network' || sources.nativePicker) && <button type="button" disabled={state?.busy} onClick={() => void sources.refresh(config, { interactive: true })}>{state?.error === '需要重新授权' ? '重新授权' : '刷新'}</button>}
          {config.id !== 'published' && <button type="button" onClick={() => sources.remove(config.id)}>移除</button>}
        </div>
        {state?.error && <p role="status">{state.cached ? '已保留缓存。' : ''}{state.error}</p>}
      </li>;
    })}</ul>
  </section>;
}
