import { parse as parseYaml } from 'yaml';
import { getLanguageIcon } from './language-icons.ts';
import type { Folder, SearchEntry, Snippet } from './types.ts';

export function buildFolders(directories: string[], snippets: Snippet[], folderConfig: string | undefined, warn: (path: string, message: string) => void): Folder {
  const folderMap = new Map<string, Folder>(directories.map(directory => [directory, { path: directory, name: directory ? directory.split('/').at(-1)! : '全部片段', children: [], snippets: [], count: 0 }]));
  for (const [directory, folder] of folderMap) if (directory) folderMap.get(directory.slice(0, Math.max(0, directory.lastIndexOf('/'))))!.children.push(folder);
  for (const snippet of snippets) folderMap.get(snippet.folder)!.snippets.push(snippet.path);
  let config: unknown[] = [];
  const folderIcons = new Map<string, string>();
  if (folderConfig !== undefined) {
    try {
      const value = parseYaml(folderConfig);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('配置必须是对象');
      if (value.folders !== undefined) {
        if (Array.isArray(value.folders)) config = value.folders;
        else warn('_folders.yml', 'folders 必须是数组，回退名称排序');
      }
    } catch (error) { warn('_folders.yml', `配置无效，回退名称排序：${(error as Error).message.split('\n')[0]}`); }
  }
  function sort(folder: Folder, rules: unknown[]) {
    const priority = new Map<string, number>();
    const childRules = new Map<string, unknown[]>();
    for (const rule of rules) {
      const entries: [string, unknown][] = typeof rule === 'string' ? [[rule, []]] : rule && typeof rule === 'object' && !Array.isArray(rule) ? Object.entries(rule) : [];
      if (!entries.length) warn('_folders.yml', `忽略无效排序项：${JSON.stringify(rule)}`);
      for (const [label, children] of entries) {
        const match = /^(.*)\[([^\[\]]*)\]$/.exec(label);
        const name = match ? match[1] : label;
        const child = folder.children.find(child => child.name === name);
        if (!child) { warn('_folders.yml', `目录不存在：${folder.path ? folder.path + '/' : ''}${name}`); continue; }
        if (match) {
          const icon = match[2].trim().toLowerCase();
          if (getLanguageIcon(icon)) folderIcons.set(child.path, icon);
          else warn('_folders.yml', `目录 ${child.path} 的图标标记无效：${JSON.stringify(match[2])}`);
        }
        if (!priority.has(name)) priority.set(name, priority.size);
        if (Array.isArray(children)) childRules.set(name, children);
        else if (children === null) childRules.set(name, []);
        else warn('_folders.yml', `${name} 的子目录排序必须是数组`);
      }
    }
    folder.children.sort((a, b) => (priority.get(a.name) ?? Infinity) - (priority.get(b.name) ?? Infinity) || a.name.localeCompare(b.name, 'zh-CN'));
    for (const child of folder.children) sort(child, childRules.get(child.name) ?? []);
    folder.count = folder.snippets.length + folder.children.reduce((total, child) => total + child.count, 0);
  }
  sort(folderMap.get('')!, config);
  function assignIcons(folder: Folder, inherited?: string) {
    const icon = folderIcons.get(folder.path) ?? inherited;
    if (icon) folder.icon = icon;
    folder.children.forEach(child => assignIcons(child, icon));
  }
  assignIcons(folderMap.get('')!);
  return folderMap.get('')!;
}

export const toSearchEntry: (snippet: Snippet) => SearchEntry = snippet => ({ path: snippet.path, name: snippet.name, tags: snippet.tags, folder: snippet.folder.split('/').join(' / '), description: snippet.descriptionText, parts: snippet.subSnippets.map(sub => ({ id: sub.id, title: sub.title, description: sub.sourceDescription, code: sub.code })) });
