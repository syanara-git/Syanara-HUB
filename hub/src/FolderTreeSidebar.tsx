import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { CategoryItem } from './types';

interface FolderTreeSidebarProps {
  categories: CategoryItem[];
  selectedCategory: string;
  onSelect: (id: string) => void;
  onAddRoot: (group: 'core' | 'library') => void;
  onAddSubfolder: (parent: CategoryItem) => void;
  onRenameFolder: (folder: CategoryItem) => void;
  onDeleteFolder: (folder: CategoryItem) => void;
}

export function FolderTreeSidebar({
  categories,
  selectedCategory,
  onSelect,
  onAddRoot,
  onAddSubfolder,
  onRenameFolder,
  onDeleteFolder,
}: FolderTreeSidebarProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const { childrenByParent, subtreeCount } = useMemo(() => {
    const map = new Map<string, CategoryItem[]>();
    for (const cat of categories) {
      const key = cat.parentId ?? `__root_${cat.group}`;
      const list = map.get(key) || [];
      list.push(cat);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.label.localeCompare(b.label));
    }

    const memo = new Map<string, number>();
    const calc = (id: string): number => {
      if (memo.has(id)) return memo.get(id)!;
      const self = categories.find((c) => c.id === id);
      let sum = self?.count || 0;
      for (const child of map.get(id) || []) {
        sum += calc(child.id);
      }
      memo.set(id, sum);
      return sum;
    };
    for (const cat of categories) calc(cat.id);

    return { childrenByParent: map, subtreeCount: memo };
  }, [categories]);

  const totalCount = categories.reduce((sum, c) => sum + c.count, 0);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderNode = (folder: CategoryItem, depth: number) => {
    const children = childrenByParent.get(folder.id) || [];
    const hasChildren = children.length > 0;
    const isExpanded = Boolean(expanded[folder.id]);
    const isSelected = selectedCategory === folder.id;
    const total = subtreeCount.get(folder.id) || 0;

    return (
      <div key={folder.id}>
        <div
          className={`group flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs transition ${
            isSelected
              ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
          }`}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
        >
          <button
            type="button"
            onClick={() => (hasChildren ? toggleExpand(folder.id) : onSelect(folder.id))}
            aria-label={isExpanded ? 'Tutup subfolder' : 'Buka subfolder'}
            className={`flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded ${
              hasChildren ? 'opacity-80 hover:bg-black/10 dark:hover:bg-white/10' : 'opacity-0 pointer-events-none'
            }`}
          >
            {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>

          <button
            type="button"
            onClick={() => {
              onSelect(folder.id);
              if (hasChildren && !isExpanded) {
                setExpanded((prev) => ({ ...prev, [folder.id]: true }));
              }
            }}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
          >
            {isSelected || isExpanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{folder.label}</span>
          </button>

          <span className="shrink-0 tabular-nums text-[10px] opacity-65 group-hover:hidden">
            {total}
          </span>

          <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
            <button
              type="button"
              onClick={() => {
                setExpanded((prev) => ({ ...prev, [folder.id]: true }));
                onAddSubfolder(folder);
              }}
              title="Tambah subfolder"
              className="cursor-pointer rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
            >
              <FolderPlus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onRenameFolder(folder)}
              title="Rename folder"
              className="cursor-pointer rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteFolder(folder)}
              title="Hapus folder"
              className="cursor-pointer rounded p-0.5 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        {hasChildren && isExpanded ? (
          <div className="flex flex-col">
            {children.map((child) => renderNode(child, depth + 1))}
          </div>
        ) : null}
      </div>
    );
  };

  const coreRoots = childrenByParent.get('__root_core') || [];
  const libraryRoots = childrenByParent.get('__root_library') || [];

  return (
    <aside className="flex w-64 shrink-0 flex-col overflow-y-auto border-r border-[var(--border)] bg-[var(--surface)] p-3">
      <button
        type="button"
        onClick={() => onSelect('all')}
        className={`mb-2 flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium ${
          selectedCategory === 'all'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
        }`}
      >
        <span className="flex items-center gap-2">
          <Folder className="h-3.5 w-3.5" /> Semua File
        </span>
        <span className="tabular-nums opacity-75">{totalCount}</span>
      </button>

      <div className="mt-2 mb-1 flex items-center justify-between px-2">
        <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Core Repo
        </span>
        <button
          type="button"
          onClick={() => onAddRoot('core')}
          title="Tambah folder core"
          className="cursor-pointer rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex flex-col gap-0.5">
        {coreRoots.map((folder) => renderNode(folder, 0))}
      </div>

      <div className="mt-4 mb-1 flex items-center justify-between px-2">
        <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Job Library
        </span>
        <button
          type="button"
          onClick={() => onAddRoot('library')}
          title="Tambah folder job/category baru"
          className="cursor-pointer rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex flex-col gap-0.5">
        {libraryRoots.map((folder) => renderNode(folder, 0))}
      </div>
    </aside>
  );
}
