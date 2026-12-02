import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type MouseEvent } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router-dom';
import { ArrowDownToLine, ArrowLeft, ArrowLeftRight, ArrowRight, Braces, Check, Code2, Folder as FolderGlyph, Library, LoaderCircle, Search, SearchX, Settings, WifiOff, X } from 'snippet-manager/icons/ui';
import { useContent } from './useContent';
import { ResizablePanes } from './ResizablePanes';
import { usePwa } from '../pwa/usePwa';
import { FolderTree } from '../features/folders/FolderTree';
import { FolderIcon } from '../features/folders/FolderIcon';
import { SnippetDetail } from '../features/snippets/SnippetDetail';
import { belongsTo, compareNames, folderLabel, folderPath, pagePath, PAGES_SOURCE, SETTINGS_PATH } from '../core/paths';
import { searchSnippets } from '../core/search';
import { readPreference, savePreference } from '../services/clipboard';
import type { Folder } from '../core/types';
import { useToastPlacement } from './useToastPlacement';
import { useToast } from './useToast';
import { useCopyModifierListener } from '../features/snippets/useCopyModifier';
import { SourceSettings } from './SourceSettings';
import { SettingsDialog } from './SettingsDialog';
import { useSourceSnippet } from './useSources';
import { useScrollActivity } from '../hooks/useScrollActivity';
import { WorkspaceFullscreenProvider, useWorkspaceFullscreen } from './WorkspaceFullscreen';

interface NavigationState { query: string; expanded: Set<string>; tab?: string; tabPath?: string }
type Action = { type: 'query'; value: string } | { type: 'expand'; path: string } | { type: 'expand-all'; paths: string[] } | { type: 'reveal'; path: string; collapse?: boolean } | { type: 'tab'; path: string; tab?: string };
function reducer(state: NavigationState, action: Action): NavigationState {
  if (action.type === 'query') return { ...state, query: action.value };
  if (action.type === 'tab') return { ...state, tab: action.tab, tabPath: action.path };
  if (action.type === 'expand-all') return { ...state, expanded: new Set(action.paths) };
  const expanded = new Set(state.expanded);
  if (action.type === 'expand') { if (expanded.has(action.path)) expanded.delete(action.path); else expanded.add(action.path); }
  else {
    const parts = action.path.split('/');
    for (let index = 1; index <= parts.length; index++) {
      const path = parts.slice(0, index).join('/');
      if (action.collapse && index === parts.length) expanded.delete(path);
      else expanded.add(path);
    }
  }
  return { ...state, expanded };
}

export function App() {
  return <WorkspaceFullscreenProvider><AppContent /></WorkspaceFullscreenProvider>;
}

function AppContent() {
  const { expanded: workspaceExpanded } = useWorkspaceFullscreen();
  const { data, error, retry, sources } = useContent();
  const pwa = usePwa();
  useCopyModifierListener();
  const [state, dispatch] = useReducer(reducer, { query: '', expanded: new Set<string>(PAGES_SOURCE ? ['published'] : []) });
  const [searchCurrent, setSearchCurrent] = useState(false);
  const { message: toast, visible: toastVisible, notify, onTransitionEnd: onToastTransitionEnd } = useToast();
  const [listScrolling, handleListScroll] = useScrollActivity();
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches);
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia('(max-width: 1100px)').matches);
  const searchRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const drawerBackRef = useRef<HTMLButtonElement>(null);
  const drawerOpener = useRef<HTMLButtonElement | null>(null);
  const restoreDone = useRef(false);
  const routeLocation = useLocation();
  const isSettings = routeLocation.pathname.replace(/\/$/, '') === SETTINGS_PATH;
  const savedBackground = routeLocation.state?.settingsBackground as Location | undefined;
  const settingsBackground = savedBackground && savedBackground.pathname !== SETTINGS_PATH ? savedBackground : undefined;
  // Render the original route beneath settings so editors and scroll positions survive.
  const location = isSettings ? settingsBackground ?? { pathname: '/', search: '', hash: '', state: null, key: 'settings-background' } : routeLocation;
  const navigate = useNavigate();
  let pathname = location.pathname.replace(/\/$/, '') || '/';
  try { pathname = decodeURIComponent(pathname); } catch { pathname = '/invalid-url'; }
  const params = new URLSearchParams(location.search);
  const snippetPath = PAGES_SOURCE ? params.get('snippet') ?? undefined : pathname.startsWith('/snippet/') ? pathname.slice(9) : undefined;
  const drawerOpen = isNarrow && Boolean(data) && snippetPath !== undefined;
  const mobileDrawer = drawerOpen && isMobile && !workspaceExpanded;
  const listDepth = location.state?.listDepth as number | undefined;
  const selected = data?.library.snippets.find(snippet => (PAGES_SOURCE ? snippet.path : snippet.path.replace(/\.md$/i, '')) === snippetPath);
  const sourceFiles = PAGES_SOURCE && selected ? sources.states[selected.path.split('/')[0]]?.catalog?.files : undefined;
  const sourceDetail = useSourceSnippet(selected, sourceFiles);
  const detailSnippet = PAGES_SOURCE ? sourceDetail?.snippet : selected;
  const toastPlacement = useToastPlacement(detailRef, Boolean(selected) && !isSettings, toast);
  const folder = selected
    ? (typeof location.state?.listFolder === 'string' ? location.state.listFolder : selected.folder)
    : PAGES_SOURCE ? params.get('folder') ?? '' : (pathname === '/folder' ? '' : pathname.startsWith('/folder/') ? pathname.slice(8) : '');
  const collapseSelectedFolder = snippetPath === undefined && Boolean(folder) && location.state?.collapsedFolder === folder;
  const query = state.query.trim();
  const noSources = PAGES_SOURCE && !sources.configs.length;
  const folders = useMemo(() => {
    const values = new Map<string, Folder>();
    if (data) { const visit = (node: Folder) => { values.set(node.path, node); node.children.forEach(visit); }; visit(data.library.folders); }
    return values;
  }, [data]);
  const navigationRoot = useMemo(() => {
    const root = data?.library.folders;
    return root && PAGES_SOURCE ? { ...root, children: root.children.filter(source => !sources.hiddenSources.has(source.path)) } : root;
  }, [data, sources.hiddenSources]);
  const searchSource = PAGES_SOURCE && searchCurrent ? folder.split('/')[0] : '';
  const results = useMemo(() => data && query ? searchSnippets(searchSource ? data.search.filter(entry => belongsTo(entry.path, searchSource)) : data.search, query) : [], [data, query, searchSource]);
  const visible = useMemo(() => {
    if (!data) return [];
    if (query) { const byPath = new Map(data.library.snippets.map(snippet => [snippet.path, snippet])); return results.map(result => byPath.get(result.path)!); }
    return data.library.snippets.filter(snippet => belongsTo(snippet.path, folder)).sort(compareNames);
  }, [data, query, results, folder]);
  useEffect(() => {
    if (isSettings) return;
    if (!data || restoreDone.current || (PAGES_SOURCE && sources.configs.some(config => !sources.states[config.id] || sources.states[config.id].busy))) return;
    restoreDone.current = true;
    if (pathname !== '/' || location.search) return;
    const previous = readPreference('snippet-manager:last');
    if (previous && data.library.snippets.some(snippet => snippet.path === previous)) navigate(pagePath(previous), { replace: true });
  }, [data, pathname, location.search, navigate, sources.configs, sources.states, isSettings]);
  const revealFolder = PAGES_SOURCE && selected ? selected.folder : folder;
  useEffect(() => {
    document.title = isSettings ? '设置 · Snippet Manager' : selected ? `${selected.name} · Snippet Manager` : 'Snippet Manager';
    if (selected && !isSettings) savePreference('snippet-manager:last', selected.path);
  }, [selected?.path, selected?.name, isSettings]);
  useEffect(() => {
    if (revealFolder) dispatch({ type: 'reveal', path: revealFolder, collapse: collapseSelectedFolder });
  }, [selected?.path, revealFolder, collapseSelectedFolder]);
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 700px)');
    const narrow = window.matchMedia('(max-width: 1100px)');
    const update = () => { setIsMobile(mobile.matches); setIsNarrow(narrow.matches); };
    mobile.addEventListener('change', update);
    narrow.addEventListener('change', update);
    return () => {
      mobile.removeEventListener('change', update);
      narrow.removeEventListener('change', update);
    };
  }, []);
  const closeDrawer = useCallback(() => {
    if (listDepth) navigate(-listDepth);
    else navigate(folderPath(folder), { replace: true });
  }, [folder, listDepth, navigate]);
  useLayoutEffect(() => {
    if (!drawerOpen) return;
    drawerBackRef.current?.focus({ preventScroll: true });
    return () => {
      // The underlying list stays mounted. Restore focus without moving its scroll position.
      const opener = drawerOpener.current;
      requestAnimationFrame(() => {
        if (drawerBackRef.current) return;
        const target = opener?.isConnected ? opener : searchRef.current;
        target?.focus({ preventScroll: true });
      });
    };
  }, [drawerOpen]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isSettings || document.querySelector('.folder-icon-popover:popover-open')) return;
      if (drawerOpen) {
        if (event.key === 'Escape') { event.preventDefault(); closeDrawer(); }
        return;
      }
      const target = event.target as HTMLElement;
      if (searchRef.current && event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !target.closest('input, textarea, [contenteditable="true"]')) { event.preventDefault(); searchRef.current.focus(); }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [closeDrawer, drawerOpen, isSettings]);
  function goHome() {
    restoreDone.current = true;
    dispatch({ type: 'query', value: '' });
    navigate('/');
  }
  function openSettings(focusAdd = false) {
    navigate(SETTINGS_PATH, { state: { settingsBackground: location, focusAdd } });
  }
  const closeSettings = useCallback(() => {
    restoreDone.current = true;
    if (settingsBackground && window.history.state?.idx > 0) navigate(-1);
    else navigate('/', { replace: true });
  }, [navigate, settingsBackground]);
  function selectFolder(path: string, collapse = false) {
    dispatch({ type: 'query', value: '' });
    if (path) dispatch({ type: 'reveal', path, collapse });
    // Preserve an explicit collapse through this navigation's automatic reveal.
    navigate(folderPath(path), { state: collapse ? { collapsedFolder: path } : null });
  }
  function openSnippet(route: string) {
    const depth = snippetPath === undefined ? 1 : listDepth && listDepth + 1;
    navigate(route, { state: { listFolder: folder, listDepth: depth } });
  }
  function selectSnippet(opener: HTMLButtonElement, path: string, tab?: string) {
    drawerOpener.current = opener;
    dispatch({ type: 'tab', path, tab });
    openSnippet(pagePath(path));
  }
  function followDrawerLink(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    const base = import.meta.env.BASE_URL;
    if (url.origin !== window.location.origin) return;
    if (PAGES_SOURCE ? url.pathname !== base || !url.searchParams.has('snippet') || url.search === location.search
      : !url.pathname.startsWith(`${base}snippet/`) || url.pathname === window.location.pathname) return;
    event.preventDefault();
    openSnippet(`/${url.pathname.slice(base.length)}${url.search}${url.hash}`);
  }
  const cacheText = !pwa.online ? '离线模式' : pwa.cache === 'dev' ? '内容实时更新' : pwa.cache === 'ready' ? (PAGES_SOURCE ? '应用可离线打开' : '全库可离线使用') : pwa.cache === 'error' ? '离线准备失败 · 重试' : '正在准备离线内容';
  const treeProps = { selected: folder, expanded: state.expanded, onExpand: (path: string) => dispatch({ type: 'expand', path }), onExpandAll: (paths: string[]) => dispatch({ type: 'expand-all', paths }), onSelect: selectFolder };
  const sourceId = snippetPath?.split('/')[0];
  const sourceLoading = PAGES_SOURCE && sourceId && sources.configs.some(config => config.id === sourceId) && (!sources.states[sourceId] || sources.states[sourceId].busy);
  const unknown = (snippetPath !== undefined && !selected) || ((PAGES_SOURCE ? params.has('folder') : pathname.startsWith('/folder')) && data && !folders.has(folder)) || (!['/', '/folder'].includes(pathname) && !pathname.startsWith('/snippet/') && !pathname.startsWith('/folder/'));
  const searchField = <div className="global-search"><Search size={17} /><input ref={searchRef} aria-label="搜索代码片段" placeholder="搜索名称、标签或代码…" value={state.query} onChange={event => dispatch({ type: 'query', value: event.target.value })} />{state.query ? <button className="clear-search" aria-label="清空搜索" onClick={() => dispatch({ type: 'query', value: '' })}><X size={15} /></button> : <kbd>/</kbd>}</div>;
  return <div className="app">
    <nav className="activity-bar" aria-label="活动栏" inert={mobileDrawer}>
      <button className="activity-button" title="全部片段" aria-label="全部片段" onClick={() => selectFolder('')}>
        <Library size={21} />
      </button>
      <button className="activity-button activity-settings" title="设置" aria-label="设置" onClick={() => openSettings()}>
        <Settings size={21} />
      </button>
    </nav>
    {!data ? <main className="loading-state">{error ? <><WifiOff size={36} /><h1>暂时无法加载内容库</h1><p>{error}。请检查网络后重试。</p><button className="primary-button" onClick={retry}>重新加载</button></> : <><LoaderCircle className="spin" size={28} /><p>正在打开你的内容库…</p></>}</main> : <ResizablePanes narrow={isNarrow} mobile={isMobile} drawerOpen={drawerOpen}
      sidebar={<aside id="folder-sidebar" className="sidebar" inert={drawerOpen || workspaceExpanded}>
        <button className="sidebar-brand" type="button" title="返回首页" aria-label="Snippet Manager 首页" onClick={goHome}>
          <span className="activity-logo" aria-hidden="true">
            <Braces size={24}><path d="m14.5 7.5-5 9" stroke="currentColor" /></Braces>
          </span>
          <span>Snippet Manager</span>
        </button>
        <FolderTree root={navigationRoot!} {...treeProps} manageSources={PAGES_SOURCE ? () => openSettings(true) : undefined} />
      </aside>}
      list={<section id="snippet-list-panel" className="snippet-panel" aria-label="片段列表" inert={drawerOpen || workspaceExpanded}>
        <div className="list-search">{searchField}</div>
        {PAGES_SOURCE && query && folder && <label className="source-search-scope"><input type="checkbox" checked={searchCurrent} onChange={event => setSearchCurrent(event.target.checked)} />仅当前代码源</label>}
        {PAGES_SOURCE && query && sources.configs.some(config => (!searchSource || config.id === searchSource) && sources.states[config.id]?.catalog?.indexing) && <p className="source-search-scope" role="status">正在索引，搜索结果会继续更新</p>}
        {query && <div className="list-header">
          <div className="list-eyebrow">SEARCH RESULTS</div><div className="list-title"><h2>搜索结果</h2><span>{visible.length}</span></div><p>匹配 “{query}”</p>
        </div>}
        <div className={`snippet-list${listScrolling ? ' is-scrolling' : ''}`} onScroll={handleListScroll}>
          {!visible.length && <div className="list-empty">{query ? <SearchX size={27} /> : <FolderGlyph size={27} />}<h3>{noSources ? '还没有添加代码源' : query ? '没有找到匹配片段' : '这个目录还没有片段'}</h3><p>{noSources ? '添加本地文件夹或网络代码源，开始浏览片段。' : query ? '试试更短的关键词，或清空搜索。' : '当前目录与子目录都没有有效 Snippet。'}</p>{noSources && <button className="primary-button" type="button" onClick={() => openSettings(true)}>添加代码源</button>}</div>}
          {visible.map((snippet, index) => <button key={snippet.path} className={`snippet-item ${selected?.path === snippet.path ? 'active' : ''}`} onClick={event => selectSnippet(event.currentTarget, snippet.path, query ? results[index]?.tabId : undefined)}>
            <div className="snippet-folder"><FolderIcon path={snippet.folder} icon={folders.get(snippet.folder)?.icon} source={folders.get(snippet.folder)?.source} size={12} /><span>{PAGES_SOURCE ? [folders.get(snippet.path.split('/')[0])?.name, ...snippet.folder.split('/').slice(1)].join(' / ') : folderLabel(snippet.folder)}</span></div>
            <div className="snippet-item-title"><strong>{snippet.name}</strong>{snippet.type === 'transform' && <span className="snippet-type-badge" role="img" aria-label="转换片段" title="转换片段"><ArrowLeftRight size={12} aria-hidden="true" /></span>}</div>
            {snippet.summary && <p>{snippet.summary}</p>}
            <div className="snippet-item-bottom"><span>{snippet.tags.slice(0, 3).map(tag => <span className="list-tag" key={tag}>{tag}</span>)}</span></div>
            {query && results[index]?.tabTitle && <div className="matched-tab"><Code2 size={11} />{results[index].tabTitle}</div>}
          </button>)}
        </div>
      </section>}
      detail={<section ref={detailRef} className={`detail-region${drawerOpen ? ' detail-drawer' : ''}`} role={drawerOpen ? 'dialog' : undefined} aria-label={drawerOpen ? '片段详情' : undefined} aria-modal={mobileDrawer || undefined} onClick={drawerOpen || PAGES_SOURCE ? followDrawerLink : undefined}>
        {drawerOpen && <div className="drawer-toolbar">
          <button type="button" ref={drawerBackRef} className="icon-button drawer-back" aria-label="返回" title="返回片段列表（Esc）" onClick={closeDrawer}><ArrowLeft size={20} /></button>
          {selected && <h1 className="drawer-title">{selected.name}{selected.type === 'transform' && <span className="snippet-type-badge snippet-heading-type"><ArrowLeftRight size={12} aria-hidden="true" />转换</span>}</h1>}
        </div>}
        <div className="detail-panel">
          {detailSnippet ? <SnippetDetail key={detailSnippet.path} snippet={detailSnippet} initialTab={state.tabPath === detailSnippet.path ? state.tab : undefined} showTitle={!drawerOpen} notify={notify} /> : <div className="folder-placeholder">
            <span className="brand-mark" aria-hidden="true"><Braces size={26}><path d="m14.5 7.5-5 9" stroke="currentColor" /></Braces></span>
            {(selected || sourceLoading) ? <p role="status">{sourceDetail?.error ?? '正在打开片段…'}</p> : unknown ? <>
              <h1>这个位置没有找到内容</h1>
              <p>{PAGES_SOURCE && sourceId ? sources.states[sourceId]?.error ?? '请确认对应代码源已添加且包含这个片段。' : '文件可能已经移动、删除，或因格式错误被跳过。'}</p>
              <button className="primary-button" onClick={() => selectFolder('')}>返回内容库<ArrowRight size={15} /></button>
            </> : <p>点击左侧列表中的代码片段，查看内容</p>}
          </div>}
        </div>
      </section>}
    />}
    <div className="mobile-cache" inert={mobileDrawer}>{!pwa.online ? <WifiOff size={12} /> : <span className="status-dot" />}{cacheText}{pwa.canInstall && <button onClick={() => void pwa.install()}>安装</button>}{pwa.cache === 'error' && <button onClick={pwa.retry}>重试</button>}</div>
    {pwa.updateReady && <div className="update-banner" role="status" inert={mobileDrawer}><ArrowDownToLine size={16} /><span>新版本已完整准备好</span><button onClick={pwa.update}>刷新更新</button></div>}
    <div className={`toast ${toastVisible ? 'visible' : ''}`} style={toastPlacement} onTransitionEnd={onToastTransitionEnd} role="status" aria-live="polite">{toast && <><Check size={15} /><span>{toast}</span></>}</div>
    {isSettings && <SettingsDialog close={closeSettings}>{PAGES_SOURCE ? <SourceSettings sources={sources} focusAdd={routeLocation.state?.focusAdd === true} /> : <p className="settings-empty">暂无可调整的设置。</p>}</SettingsDialog>}
  </div>;
}
