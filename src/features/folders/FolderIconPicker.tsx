import { useEffect, useId, useRef, useState } from 'react';
import type { Folder } from '../../core/types';
import { folderColors, folderIconOptions, folderLanguages, isSingleEmoji, type FolderAppearance, type FolderIconName } from '../../core/folder-appearance';
import { getLanguageIcon } from '../../core/language-icons';
import { languageName } from '../../core/language-name';
import { setFolderAppearance, useFolderAppearance } from '../../services/folder-appearance';
import { FolderIconGlyph } from './FolderIcon';

const tabs = [['icon', '图标'], ['emoji', 'Emoji'], ['language', '代码语言']] as const;
const emojiGroups = [
  ['开发', [['💻', '电脑 开发'], ['⌨️', '键盘'], ['🖥️', '显示器 桌面'], ['📱', '手机'], ['⚙️', '齿轮 设置'], ['🔧', '扳手 工具'], ['🛠️', '工具'], ['🧪', '测试 实验'], ['🐛', '虫 调试 bug'], ['🚀', '火箭 发布'], ['🌐', '网络 地球'], ['🤖', '机器人 AI'], ['🔌', '插头 接口'], ['📡', '信号'], ['🔒', '锁 安全'], ['🔑', '钥匙']]],
  ['整理', [['📁', '文件夹'], ['📂', '打开文件夹'], ['📚', '书本 文档'], ['📖', '阅读'], ['📝', '笔记'], ['📌', '固定'], ['🔖', '书签'], ['📦', '包 收纳'], ['🗂️', '分类'], ['🗃️', '归档'], ['🧰', '工具箱'], ['💼', '工作'], ['🗒️', '清单'], ['📊', '统计 数据'], ['🗓️', '日历'], ['🔍', '搜索']]],
  ['常用', [['⭐', '星 收藏'], ['❤️', '爱心 喜欢'], ['🔥', '火 热门'], ['💡', '灵感 灯泡'], ['🎯', '目标'], ['✅', '完成 对勾'], ['🎨', '设计 调色'], ['✨', '闪光'], ['🎉', '庆祝'], ['☕', '咖啡'], ['🎵', '音乐'], ['🎮', '游戏'], ['⚡', '闪电'], ['🏠', '家 首页'], ['🧩', '拼图 模块'], ['🌟', '星星']]],
  ['自然', [['🌱', '幼苗 开始'], ['🌿', '植物'], ['🌳', '树'], ['🌸', '花'], ['🍀', '幸运'], ['🌈', '彩虹'], ['☀️', '太阳'], ['🌙', '月亮'], ['☁️', '云'], ['🌊', '海 浪'], ['🐍', '蛇 python'], ['🐳', '鲸 docker'], ['🦀', '螃蟹 rust'], ['🐧', '企鹅 linux'], ['🦊', '狐狸'], ['🐈', '猫']]],
] as const;

export default function FolderIconPicker({ folder }: { folder: Folder }) {
  const appearance = useFolderAppearance(folder.path);
  const defaultTab = getLanguageIcon(folder.icon ?? '') ? 'language' : 'icon';
  const [tab, setTab] = useState<FolderAppearance['type']>(appearance?.type ?? defaultTab);
  const [query, setQuery] = useState('');
  const [color, setColor] = useState(appearance?.type === 'icon' ? appearance.color : folderColors[0][0]);
  const [iconName, setIconName] = useState<FolderIconName>(appearance?.type === 'icon' ? appearance.name : folder.source ? 'database' : 'folder');
  const [emoji, setEmoji] = useState('');
  const id = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const browsedTabs = useRef(false);
  useEffect(() => {
    if (appearance && !browsedTabs.current) setTab(appearance.type);
    if (appearance?.type === 'icon') { setColor(appearance.color); setIconName(appearance.name); }
  }, [appearance]);
  const matches = (value: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  function changeTab(next: FolderAppearance['type']) { browsedTabs.current = true; setTab(next); setQuery(''); }
  const selectedLanguage = appearance?.type === 'language' ? appearance.language : !appearance ? folder.icon : undefined;
  const activeLanguage = folderLanguages.find(language => language === selectedLanguage)
    ?? folderLanguages.find(language => selectedLanguage && getLanguageIcon(selectedLanguage) === getLanguageIcon(language));

  return <>
    <div className="folder-icon-tabs" role="tablist" aria-label="图标类型">{tabs.map(([type, label], index) => <button key={type} ref={node => { tabRefs.current[index] = node; }} type="button" role="tab" id={`${id}-${type}`} aria-controls={`${id}-panel`} aria-selected={tab === type} tabIndex={tab === type ? 0 : -1} onClick={() => changeTab(type)} onKeyDown={event => {
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined;
      if (next === undefined) return;
      event.preventDefault(); changeTab(tabs[next][0]); tabRefs.current[next]?.focus();
    }}>{label}</button>)}</div>
    <div className="folder-icon-picker-body" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
      <input className="folder-icon-search" type="search" aria-label="搜索图标" placeholder={tab === 'emoji' ? '搜索 Emoji…' : tab === 'language' ? '搜索代码语言…' : '搜索图标…'} value={query} onChange={event => setQuery(event.target.value)} />
      {tab === 'icon' && <>
        <div className="folder-icon-grid" role="group" aria-label="选择图标">{folderIconOptions.filter(([name, label]) => matches(`${name} ${label}`)).map(([name, label]) => <button key={name} type="button" title={label} aria-label={`选择图标：${label.split(' ')[0]}`} aria-pressed={appearance?.type === 'icon' && appearance.name === name || !appearance && !folder.icon && name === (folder.source ? 'database' : 'folder')} onClick={() => { setIconName(name); setFolderAppearance(folder.path, { type: 'icon', name, color }); }}>
          <FolderIconGlyph size={20} appearance={{ type: 'icon', name, color }} />
        </button>)}</div>
        <div className="folder-icon-colors" role="group" aria-label="图标颜色"><span>颜色</span><div>{folderColors.map(([value, label]) => <button key={value} type="button" className="folder-color" title={label} aria-label={`颜色：${label}`} aria-pressed={color === value} style={{ backgroundColor: value }} onClick={() => { setColor(value); setFolderAppearance(folder.path, { type: 'icon', name: iconName, color: value }); }}><span aria-hidden="true">{color === value ? '✓' : ''}</span></button>)}</div></div>
        {!folderIconOptions.some(([name, label]) => matches(`${name} ${label}`)) && <p className="folder-picker-empty">没有匹配的图标</p>}
      </>}
      {tab === 'emoji' && <>
        <form className="folder-emoji-input" onSubmit={event => { event.preventDefault(); const value = emoji.trim(); if (isSingleEmoji(value)) setFolderAppearance(folder.path, { type: 'emoji', value }); }}>
          <input type="text" aria-label="自定义 Emoji" placeholder="粘贴一个 Emoji" value={emoji} maxLength={64} onChange={event => setEmoji(event.target.value)} /><button type="submit" disabled={!isSingleEmoji(emoji.trim())}>使用</button>
        </form>
        {emoji && !isSingleEmoji(emoji.trim()) && <p className="folder-emoji-error" role="alert">请输入一个 Emoji</p>}
        {emojiGroups.map(([group, options]) => {
          const filtered = options.filter(([value, label]) => matches(`${value} ${label} ${group}`));
          return filtered.length ? <section className="folder-emoji-group" key={group}><h3>{group}</h3><div className="folder-icon-grid">{filtered.map(([value, label]) => <button key={value} type="button" title={label} aria-label={`Emoji：${label.split(' ')[0]}`} aria-pressed={appearance?.type === 'emoji' && appearance.value === value} onClick={() => { setEmoji(''); setFolderAppearance(folder.path, { type: 'emoji', value }); }}><span className="folder-emoji">{value}</span></button>)}</div></section> : null;
        })}
        {!emojiGroups.some(([group, options]) => options.some(([value, label]) => matches(`${value} ${label} ${group}`))) && <p className="folder-picker-empty">没有匹配的 Emoji</p>}
      </>}
      {tab === 'language' && <>
        <div className="folder-icon-grid folder-language-grid" role="group" aria-label="选择代码语言">{folderLanguages.filter(language => matches(`${language} ${languageName(language)}`)).map(language => <button key={language} type="button" title={languageName(language)} aria-label={`代码语言：${languageName(language)}`} aria-pressed={activeLanguage === language} onClick={() => setFolderAppearance(folder.path, { type: 'language', language })}><FolderIconGlyph size={22} appearance={{ type: 'language', language }} /><span>{languageName(language)}</span></button>)}</div>
        {!folderLanguages.some(language => matches(`${language} ${languageName(language)}`)) && <p className="folder-picker-empty">没有匹配的语言</p>}
      </>}
    </div>
    <footer className="folder-icon-picker-footer"><button type="button" disabled={!appearance} onClick={() => { setFolderAppearance(folder.path); setColor(folderColors[0][0]); setIconName(folder.source ? 'database' : 'folder'); changeTab(defaultTab); }}>恢复默认</button></footer>
  </>;
}
