import { Database, Folder } from 'snippet-manager/icons/ui';
import { getLanguageIcon } from '../../core/language-icons';
import { LanguageIcon } from '../snippets/LanguageIcon';
import type { FolderAppearance } from '../../core/folder-appearance';
import { useFolderAppearance } from '../../services/folder-appearance';
import { folderIconComponents } from './folder-icon-catalog';

interface Props { icon?: string; size?: number; source?: boolean }

export function FolderIconGlyph({ icon, size = 16, source, appearance }: Props & { appearance?: FolderAppearance }) {
  if (appearance?.type === 'icon') {
    const Icon = folderIconComponents[appearance.name];
    return <Icon size={size} style={{ color: appearance.color }} data-folder-custom-icon={appearance.name} aria-hidden="true" />;
  }
  if (appearance?.type === 'emoji') return <span className="folder-emoji" style={{ fontSize: size }} data-folder-emoji={appearance.value} aria-hidden="true">{appearance.value}</span>;
  if (appearance?.type === 'language') return <LanguageIcon language={appearance.language} size={size} />;
  if (source) return <Database size={size} aria-hidden="true" data-source-icon="" />;
  if (icon && getLanguageIcon(icon)) return <LanguageIcon language={icon} size={size} />;
  return <Folder size={size} aria-hidden="true" focusable="false" data-folder-icon="default" />;
}

export function FolderIcon({ path, ...props }: Props & { path?: string }) {
  const appearance = useFolderAppearance(path);
  return <FolderIconGlyph {...props} appearance={appearance} />;
}
