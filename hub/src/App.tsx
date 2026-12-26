import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FileText,
  LogOut,
  Moon,
  Network,
  Save,
  Search,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  collectDescendantIds,
  createCategory,
  deleteCategory,
  deleteFile,
  downloadSingleFile,
  exportCategoryBundle,
  fetchCategories,
  fetchFile,
  fetchFiles,
  renameCategory,
  saveFile,
  uploadMultipleFiles,
} from './api';
import { AuthGate } from './AuthGate';
import { FolderTreeSidebar } from './FolderTreeSidebar';
import { GraphView } from './GraphView';
import type { CategoryItem, FileDetail, FileSummary, UploadResultItem } from './types';

type ViewMode = 'split' | 'edit' | 'preview';

type FolderModalState =
  | { kind: 'add-root'; group: 'core' | 'library' }
  | { kind: 'add-sub'; parent: CategoryItem }
  | { kind: 'rename'; folder: CategoryItem }
  | null;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function defaultTemplateFor(folderLabel: string, filename: string): string {
  if (filename.toLowerCase().endsWith('.json')) {
    return JSON.stringify(
      {
        mcpServers: {
          example: {
            command: 'npx',
            args: ['-y', '@example/mcp-server'],
            env: {
              API_KEY: 'CHANGE_ME',
            },
          },
        },
      },
      null,
      2,
    );
  }

  const title = filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  return `# ${title}\n\n- **Folder**: ${folderLabel}\n- **Type**: Skill / Prompt / Guide\n\n## Purpose\nJelaskan tujuan dokumen ini.\n\n## Rules & Checklist\n- [ ] Rule 1\n- [ ] Rule 2\n`;
}

export function App() {
  return (
    <AuthGate>
      {({ email, signOut }) => <HubWorkspace email={email} signOut={signOut} />}
    </AuthGate>
  );
}

function HubWorkspace({ email, signOut }: { email: string; signOut: () => Promise<void> }) {
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('ops_hub_theme');
    return saved ? saved === 'dark' : true;
  });

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [extFilter, setExtFilter] = useState('all');
  const [files, setFiles] = useState<FileSummary[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const [activeFile, setActiveFile] = useState<FileDetail | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const [folderModal, setFolderModal] = useState<FolderModalState>(null);
  const [folderInput, setFolderInput] = useState('');

  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [showGraph, setShowGraph] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTarget, setUploadTarget] = useState('');
  const [uploadQueue, setUploadQueue] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadResults, setUploadResults] = useState<UploadResultItem[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('ops_hub_theme', dark ? 'dark' : 'light');
  }, [dark]);

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setNotice({ text, tone });
    window.setTimeout(() => setNotice(null), 3400);
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.label);
    return map;
  }, [categories]);

  const selectedFolderObj = useMemo(
    () => categories.find((c) => c.id === selectedCategory) || null,
    [categories, selectedCategory],
  );

  const targetCategoryId = useMemo(() => {
    if (selectedCategory !== 'all' && categoryMap.has(selectedCategory)) {
      return selectedCategory;
    }
    return categories[0]?.id || 'library/frontend';
  }, [selectedCategory, categoryMap, categories]);

  const queryCategoryIds = useMemo<string[] | 'all'>(() => {
    if (selectedCategory === 'all') return 'all';
    return collectDescendantIds(categories, selectedCategory);
  }, [selectedCategory, categories]);

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetchCategories();
      setCategories(res.categories);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat folder.', 'err');
    }
  }, [notify]);

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const res = await fetchFiles(queryCategoryIds, searchQuery, extFilter, categoryMap);
      setFiles(res.files);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat daftar file.', 'err');
    } finally {
      setLoadingFiles(false);
    }
  }, [queryCategoryIds, searchQuery, extFilter, categoryMap, notify]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadFiles();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loadFiles]);

  const isDirty = useMemo(() => {
    if (!activeFile) return false;
    return draftName !== activeFile.name || draftContent !== activeFile.content;
  }, [activeFile, draftName, draftContent]);

  const jsonStatus = useMemo(() => {
    if (!draftName.toLowerCase().endsWith('.json')) return null;
    try {
      JSON.parse(draftContent);
      return { valid: true, message: 'JSON Valid' };
    } catch {
      return { valid: false, message: 'JSON Tidak Valid' };
    }
  }, [draftName, draftContent]);

  const openFile = async (category: string, name: string) => {
    try {
      const detail = await fetchFile(category, name);
      setActiveFile(detail);
      setDraftName(detail.name);
      setDraftContent(detail.content);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuka file.', 'err');
    }
  };

  const handleSave = async () => {
    if (!activeFile) return;
    setSaving(true);
    try {
      const result = await saveFile({
        category: activeFile.category,
        name: draftName.trim(),
        previousName: activeFile.name,
        content: draftContent,
      });
      setActiveFile({ ...result, content: draftContent });
      setDraftName(result.name);
      await Promise.all([loadCategories(), loadFiles()]);
      notify(`Tersimpan: ${result.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan file.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFile = async () => {
    if (!activeFile) return;
    const confirmed = window.confirm(`Hapus file "${activeFile.name}"?`);
    if (!confirmed) return;
    try {
      await deleteFile(activeFile.category, activeFile.name);
      const removedName = activeFile.name;
      setActiveFile(null);
      setDraftName('');
      setDraftContent('');
      await Promise.all([loadCategories(), loadFiles()]);
      notify(`Dihapus: ${removedName}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus file.', 'err');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draftContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      notify('Isi file disalin ke clipboard.');
    } catch {
      notify('Gagal menyalin ke clipboard.', 'err');
    }
  };

  const handleFolderModalSubmit = async () => {
    if (!folderModal || !folderInput.trim()) return;
    try {
      if (folderModal.kind === 'add-root') {
        const created = await createCategory({
          name: folderInput,
          group: folderModal.group,
        });
        await loadCategories();
        setSelectedCategory(created.id);
        notify(`Folder "${created.label}" dibuat.`);
      } else if (folderModal.kind === 'add-sub') {
        const created = await createCategory({
          name: folderInput,
          parentId: folderModal.parent.id,
          group: folderModal.parent.group,
        });
        await loadCategories();
        setSelectedCategory(created.id);
        notify(`Subfolder "${created.label}" dibuat di ${folderModal.parent.label}.`);
      } else if (folderModal.kind === 'rename') {
        await renameCategory(folderModal.folder.id, folderInput);
        await loadCategories();
        notify(`Folder diubah menjadi "${folderInput.trim()}".`);
      }
      setFolderModal(null);
      setFolderInput('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memproses folder.', 'err');
    }
  };

  const handleDeleteFolder = async (folder: CategoryItem) => {
    const descendants = collectDescendantIds(categories, folder.id);
    const subfolderCount = descendants.length - 1;
    const confirmed = window.confirm(
      `Hapus folder "${folder.label}"?${
        subfolderCount > 0 ? `\n${subfolderCount} subfolder beserta semua file di dalamnya juga akan terhapus.` : '\nSemua file di dalamnya akan ikut terhapus.'
      }`,
    );
    if (!confirmed) return;

    try {
      await deleteCategory(folder.id);
      if (descendants.includes(selectedCategory)) {
        setSelectedCategory('all');
      }
      if (activeFile && descendants.includes(activeFile.category)) {
        setActiveFile(null);
        setDraftName('');
        setDraftContent('');
      }
      await Promise.all([loadCategories(), loadFiles()]);
      notify(`Folder "${folder.label}" dihapus.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus folder.', 'err');
    }
  };

  const handleCreateFile = async () => {
    let name = newFileName.trim();
    if (!name) return;
    if (!name.includes('.')) name = `${name}.md`;
    try {
      const label = categoryMap.get(targetCategoryId) || targetCategoryId;
      const content = defaultTemplateFor(label, name);
      await saveFile({ category: targetCategoryId, name, content });
      setNewFileName('');
      setShowNewFile(false);
      await Promise.all([loadCategories(), loadFiles()]);
      await openFile(targetCategoryId, name);
      notify(`File "${name}" dibuat di ${label}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat file.', 'err');
    }
  };

  const openUploadModal = (initialFiles: File[] = []) => {
    setUploadTarget(targetCategoryId);
    setUploadQueue(initialFiles);
    setUploadResults(null);
    setUploadOpen(true);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const dropped = Array.from(event.dataTransfer.files || []);
    if (dropped.length > 0) {
      openUploadModal(dropped);
    }
  };

  const handleRunUpload = async () => {
    if (uploadQueue.length === 0 || !uploadTarget) return;
    setUploading(true);
    try {
      const results = await uploadMultipleFiles(uploadTarget, uploadQueue);
      setUploadResults(results);
      const okCount = results.filter((r) => r.ok).length;
      if (okCount > 0) {
        await Promise.all([loadCategories(), loadFiles()]);
        notify(`${okCount} dari ${results.length} file berhasil di-upload.`);
      }
    } finally {
      setUploading(false);
    }
  };

  const folderOptions = useMemo(() => {
    const labelPath = (cat: CategoryItem): string => {
      const parts = [cat.label];
      let parentId = cat.parentId;
      while (parentId) {
        const p = categories.find((c) => c.id === parentId);
        if (!p) break;
        parts.unshift(p.label);
        parentId = p.parentId;
      }
      return parts.join(' / ');
    };
    return categories
      .map((c) => ({ id: c.id, path: labelPath(c) }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [categories]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Topbar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
            <FileCode2 className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-tight">Syanara HUB</h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              Repo Skills, Agents, MCP &amp; Nested Folders
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGraph((v) => !v)}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
              showGraph
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            Graph
          </button>
          <button
            type="button"
            onClick={() => openUploadModal([])}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Multi
          </button>
          <button
            type="button"
            onClick={() =>
              exportCategoryBundle(
                queryCategoryIds,
                selectedFolderObj?.label || 'all',
              )
            }
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Archive className="h-3.5 w-3.5" />
            Export
          </button>
          <button
            type="button"
            onClick={() => setShowNewFile((v) => !v)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            File Baru
          </button>
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label="Ganti tema"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={signOut}
            title={`Keluar (${email})`}
            aria-label="Keluar"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--danger)]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Inline create file bar */}
      {showNewFile ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs">
          <span>
            Buat di <strong>{categoryMap.get(targetCategoryId) || targetCategoryId}</strong>:
          </span>
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateFile()}
            placeholder="contoh: midtrans-webhook.md atau stripe-mcp.json"
            className="h-7 w-72 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
          />
          <button
            type="button"
            onClick={handleCreateFile}
            className="h-7 cursor-pointer rounded bg-[var(--accent)] px-3 font-medium text-white"
          >
            Buat
          </button>
          <button
            type="button"
            onClick={() => setShowNewFile(false)}
            className="h-7 cursor-pointer rounded px-2 text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            Batal
          </button>
        </div>
      ) : null}

      {/* Main layout: Graph View OR 3-pane editor */}
      {showGraph ? (
        <GraphView
          categories={categories}
          dark={dark}
          onOpenFile={(category, name) => openFile(category, name)}
          onSelectFolder={(catId) => setSelectedCategory(catId)}
          onClose={() => setShowGraph(false)}
        />
      ) : (
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <FolderTreeSidebar
          categories={categories}
          selectedCategory={selectedCategory}
          onSelect={setSelectedCategory}
          onAddRoot={(group) => {
            setFolderInput('');
            setFolderModal({ kind: 'add-root', group });
          }}
          onAddSubfolder={(parent) => {
            setFolderInput('');
            setFolderModal({ kind: 'add-sub', parent });
          }}
          onRenameFolder={(folder) => {
            setFolderInput(folder.label);
            setFolderModal({ kind: 'rename', folder });
          }}
          onDeleteFolder={handleDeleteFolder}
        />

        {/* Middle: file list */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex w-80 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg)] ${
            isDragging ? 'ring-2 ring-[var(--accent)] ring-inset' : ''
          }`}
        >
          <div className="flex flex-col gap-2 border-b border-[var(--border)] p-3">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span className="truncate font-medium text-[var(--text)]">
                {selectedFolderObj ? selectedFolderObj.label : 'Semua File'}
              </span>
              <span className="tabular-nums">{files.length} file</span>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari file atau isi..."
                className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pr-2.5 pl-8 text-xs"
              />
            </div>
            <div className="flex gap-1">
              {['all', '.md', '.json', '.yaml'].map((ext) => (
                <button
                  key={ext}
                  type="button"
                  onClick={() => setExtFilter(ext)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium ${
                    extFilter === ext
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  {ext === 'all' ? 'Semua' : ext}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {isDragging ? (
              <div className="mb-2 rounded-lg border border-dashed border-[var(--accent)] bg-[var(--accent-soft)] p-4 text-center text-xs font-medium text-[var(--accent)]">
                Lepas beberapa file .md / .json di sini untuk upload massal
              </div>
            ) : null}

            {loadingFiles ? (
              <p className="p-4 text-center text-xs text-[var(--text-muted)]">Memuat...</p>
            ) : files.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--text-muted)]">
                Belum ada file di folder ini. Klik <strong>File Baru</strong> atau drag &amp; drop
                banyak file ke sini.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {files.map((item) => {
                  const isActive =
                    activeFile?.category === item.category && activeFile?.name === item.name;
                  return (
                    <div
                      key={`${item.category}/${item.name}`}
                      className={`group flex flex-col gap-1 rounded-lg border p-2.5 transition ${
                        isActive
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                          : 'border-transparent bg-[var(--surface)] hover:border-[var(--border)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openFile(item.category, item.name)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <p className="truncate text-xs font-semibold text-[var(--text)]">
                            {item.name}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                            {item.categoryLabel} · {formatBytes(item.size)}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadSingleFile(item.category, item.name)}
                          aria-label={`Download ${item.name}`}
                          className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {item.preview ? (
                        <p className="line-clamp-2 text-[11px] leading-snug text-[var(--text-muted)]">
                          {item.preview}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: editor / preview */}
        <main className="flex min-w-0 flex-1 flex-col bg-[var(--surface)]">
          {!activeFile ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-[var(--text-muted)]">
              <FileText className="h-10 w-10 opacity-40" />
              <p className="text-sm font-medium text-[var(--text)]">
                Pilih file untuk melihat atau mengedit
              </p>
              <p className="max-w-sm text-xs">
                Arahkan kursor ke folder di sidebar untuk <strong>tambah subfolder</strong>,{' '}
                <strong>rename</strong>, atau <strong>hapus folder</strong>.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="max-w-[200px] shrink-0 truncate rounded bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                    {categoryMap.get(activeFile.category) || activeFile.category}/
                  </span>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    aria-label="Nama file"
                    className="h-8 min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium"
                  />
                  {jsonStatus ? (
                    <span
                      className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-medium ${
                        jsonStatus.valid
                          ? 'bg-[var(--success-soft)] text-[var(--success)]'
                          : 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      }`}
                    >
                      {jsonStatus.message}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="mr-1 flex rounded-lg border border-[var(--border)] p-0.5 text-[11px]">
                    {(['edit', 'split', 'preview'] as ViewMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setViewMode(mode)}
                        className={`cursor-pointer rounded px-2 py-1 capitalize ${
                          viewMode === mode
                            ? 'bg-[var(--surface-muted)] font-medium text-[var(--text)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopy}
                    title="Copy isi file"
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs hover:bg-[var(--surface-muted)]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadSingleFile(activeFile.category, activeFile.name)}
                    title="Download file"
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs hover:bg-[var(--surface-muted)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || !isDirty}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Menyimpan...' : 'Simpan'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteFile}
                    title="Hapus file"
                    className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-[var(--border)] px-2.5 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid min-h-0 flex-1 grid-cols-1 divide-x divide-[var(--border)] overflow-hidden lg:grid-cols-2">
                {viewMode !== 'preview' ? (
                  <textarea
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    spellCheck={false}
                    className={`h-full w-full resize-none bg-[var(--bg)] p-4 font-mono text-xs leading-relaxed text-[var(--text)] outline-none ${
                      viewMode === 'edit' ? 'lg:col-span-2' : ''
                    }`}
                  />
                ) : null}

                {viewMode !== 'edit' ? (
                  <div
                    className={`markdown-preview h-full overflow-y-auto p-5 text-sm ${
                      viewMode === 'preview' ? 'lg:col-span-2' : ''
                    }`}
                  >
                    {activeFile.ext === '.json' || draftName.toLowerCase().endsWith('.json') ? (
                      <pre className="text-xs">
                        <code>{draftContent}</code>
                      </pre>
                    ) : (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{draftContent}</ReactMarkdown>
                    )}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </main>
      </div>
      )}

      {/* Folder Create / Subfolder / Rename Modal */}
      {folderModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {folderModal.kind === 'add-root'
                  ? `Tambah Folder ${folderModal.group === 'core' ? 'Core' : 'Job Library'}`
                  : folderModal.kind === 'add-sub'
                    ? `Tambah Subfolder di "${folderModal.parent.label}"`
                    : `Rename Folder "${folderModal.folder.label}"`}
              </h2>
              <button
                type="button"
                onClick={() => setFolderModal(null)}
                className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleFolderModalSubmit()}
              placeholder="Contoh: Payment Gateway"
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFolderModal(null)}
                className="h-8 cursor-pointer rounded-lg border border-[var(--border)] px-3 text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleFolderModalSubmit}
                className="h-8 cursor-pointer rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Multiple File Upload Modal */}
      {uploadOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Upload Multiple File (.md / .json)</h2>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mb-3 flex flex-col gap-1 text-xs font-medium">
              Folder Tujuan
              <select
                value={uploadTarget}
                onChange={(e) => setUploadTarget(e.target.value)}
                className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
              >
                {folderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.path}
                  </option>
                ))}
              </select>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.json,.txt,.yaml,.yml"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) {
                  setUploadQueue((prev) => [...prev, ...picked]);
                  setUploadResults(null);
                }
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] p-5 text-xs text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Upload className="h-5 w-5" />
              <span>Klik untuk pilih banyak file (.md, .json, .yaml, .txt)</span>
            </button>

            {uploadQueue.length > 0 ? (
              <div className="mt-3 max-h-40 overflow-y-auto rounded-lg border border-[var(--border)] divide-y divide-[var(--border)]">
                {uploadQueue.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between px-3 py-1.5 text-xs"
                  >
                    <span className="truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setUploadQueue((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {uploadResults ? (
              <div className="mt-3 max-h-32 space-y-1 overflow-y-auto text-xs">
                {uploadResults.map((res, idx) => (
                  <div key={`${res.name}-${idx}`} className="flex items-center gap-1.5">
                    {res.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                    )}
                    <span className="truncate">{res.name}</span>
                    {res.error ? (
                      <span className="text-[var(--danger)]">— {res.error}</span>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="h-8 cursor-pointer rounded-lg border border-[var(--border)] px-3 text-xs"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={uploading || uploadQueue.length === 0}
                onClick={handleRunUpload}
                className="h-8 cursor-pointer rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {uploading ? 'Mengupload...' : `Upload (${uploadQueue.length} file)`}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div
          className={`fixed right-4 bottom-4 z-50 rounded-lg border px-4 py-2 text-xs font-medium shadow-lg ${
            notice.tone === 'ok'
              ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
              : 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]'
          }`}
        >
          {notice.text}
        </div>
      ) : null}
    </div>
  );
}
