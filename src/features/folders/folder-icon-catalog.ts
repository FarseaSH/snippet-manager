import { Archive, BookOpen, Bookmark, Box, Briefcase, Bug, Cloud, Code2, Coffee, Database, FlaskConical, Folder, FolderOpen, GitBranch, Globe, Heart, Image, Layers, Lightbulb, Lock, Package, Rocket, Server, Settings, Shield, Star, Terminal, Wrench } from 'snippet-manager/icons/folders';
import type { FolderIconName } from '../../core/folder-appearance';
import type { LucideIcon } from 'lucide-react';

export const folderIconComponents: Record<FolderIconName, LucideIcon> = {
  folder: Folder, 'folder-open': FolderOpen, 'book-open': BookOpen, bookmark: Bookmark,
  archive: Archive, box: Box, briefcase: Briefcase, code: Code2, terminal: Terminal,
  database: Database, server: Server, cloud: Cloud, globe: Globe, 'git-branch': GitBranch,
  package: Package, layers: Layers, bug: Bug, flask: FlaskConical, wrench: Wrench,
  settings: Settings, lightbulb: Lightbulb, rocket: Rocket, star: Star, heart: Heart,
  shield: Shield, lock: Lock, image: Image, coffee: Coffee,
};
