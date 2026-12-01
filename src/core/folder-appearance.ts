import { languageName } from './language-name.ts';

export const folderIconOptions = [
  ['folder', '文件夹'], ['folder-open', '打开的文件夹'], ['book-open', '书本 文档'], ['bookmark', '书签'],
  ['archive', '归档'], ['box', '收纳 箱子'], ['briefcase', '工作 公文包'], ['code', '代码'],
  ['terminal', '终端 命令'], ['database', '数据库'], ['server', '服务器'], ['cloud', '云端'],
  ['globe', '网络 地球'], ['git-branch', 'Git 分支'], ['package', '包 依赖'], ['layers', '图层'],
  ['bug', '调试 Bug'], ['flask', '测试 实验'], ['wrench', '工具 扳手'], ['settings', '设置'],
  ['lightbulb', '灵感 灯泡'], ['rocket', '火箭 发布'], ['star', '星标 收藏'], ['heart', '喜欢 爱心'],
  ['shield', '安全 盾牌'], ['lock', '锁 私密'], ['image', '图片'], ['coffee', '咖啡'],
] as const;
export type FolderIconName = typeof folderIconOptions[number][0];
export type FolderAppearance =
  | { type: 'icon'; name: FolderIconName; color: string }
  | { type: 'emoji'; value: string }
  | { type: 'language'; language: string };

export const folderColors = [
  ['#71717a', '灰色'], ['#c2410c', '深橙'], ['#d97706', '琥珀'], ['#16a34a', '绿色'],
  ['#0891b2', '青色'], ['#2563eb', '蓝色'], ['#7c3aed', '紫色'], ['#db2777', '粉色'],
] as const;
export const folderLanguages = (['python', 'javascript', 'typescript', 'java', 'powershell', 'bash', 'bat', 'zsh', 'c', 'cpp', 'csharp', 'go', 'rust', 'ruby', 'php', 'swift', 'kotlin', 'dart', 'scala', 'lua', 'r', 'html', 'css', 'scss', 'sass', 'json', 'yaml', 'xml', 'markdown', 'dockerfile', 'graphql', 'sql', 'mysql', 'postgresql', 'sqlite'] as const).slice().sort((a, b) => languageName(a).localeCompare(languageName(b), 'en'));

export function isSingleEmoji(value: string): boolean {
  if (!value || value.length > 64 || !/(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)/u.test(value)) return false;
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value)].length === 1;
}

export function isFolderAppearance(value: unknown): value is FolderAppearance {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (item.type === 'icon') return folderIconOptions.some(([name]) => name === item.name) && typeof item.color === 'string' && /^#[\da-f]{6}$/i.test(item.color);
  if (item.type === 'emoji') return typeof item.value === 'string' && isSingleEmoji(item.value);
  if (item.type === 'language') return folderLanguages.some(language => language === item.language);
  return false;
}
