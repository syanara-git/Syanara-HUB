import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Archive,
  Check,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  LogOut,
  Moon,
  Save,
  Search,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createCategory,
  deleteFile,
  downloadSingleFile,
  exportCategoryBundle,
  fetchCategories,
  fetchFile,
  fetchFiles,
  saveFile,
} from './api';
import { AuthGate } from './AuthGate';
import type { CategoryItem, FileDetail, FileSummary } from './types';

type ViewMode = 'split' | 'edit' | 'preview';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function defaultTemplateFor(category: string, filename: string): string {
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

  const role = category.replace(/^library\//, '').toUpperCase();
  const title = filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  return `# ${title}\n\n- **Role / Category**: ${role}\n- **Type**: Skill / Prompt / Guide\n\n## Purpose\nJelaskan tujuan dokumen ini.\n\n## Rules & Checklist\n- [ ] Rule 1\n- [ ] Rule 2\n`;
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

  const [newRoleName, setNewRoleName] = useState('');
  const [showNewRole, setShowNewRole] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('ops_hub_theme', dark ? 'dark' : 'light');
  }, [dark]);

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setNotice({ text, tone });
    window.setTimeout(() => setNotice(null), 3200);
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetchCategories();
      setCategories(res.categories);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat kategori.', 'err');
    }
  }, [notify]);

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const res = await fetchFiles(selectedCategory, searchQuery, extFilter);
      setFiles(res.files);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat daftar file.', 'err');
    } finally {
      setLoadingFiles(false);
    }
  }, [selectedCategory, searchQuery, extFilter, notify]);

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

  const handleDelete = async () => {
    if (!activeFile) return;
    const confirmed = window.confirm(`Hapus "${activeFile.name}" dari ${activeFile.category}?`);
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

  const handleCreateCategory = async () => {
    if (!newRoleName.trim()) return;
    try {
      const created = await createCategory(newRoleName.trim());
      setNewRoleName('');
      setShowNewRole(false);
      await loadCategories();
      setSelectedCategory(created.id);
      notify(`Kategori "${created.label}" dibuat.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat kategori.', 'err');
    }
  };

  const targetCategoryForNewFile =
    selectedCategory === 'all' ? 'library/frontend' : selectedCategory;

  const handleCreateFile = async () => {
    let name = newFileName.trim();
    if (!name) return;
    if (!name.includes('.')) name = `${name}.md`;
    try {
      const content = defaultTemplateFor(targetCategoryForNewFile, name);
      await saveFile({ category: targetCategoryForNewFile, name, content });
      setNewFileName('');
      setShowNewFile(false);
      await Promise.all([loadCategories(), loadFiles()]);
      await openFile(targetCategoryForNewFile, name);
      notify(`File "${name}" dibuat di ${targetCategoryForNewFile}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat file.', 'err');
    }
  };

  const uploadBrowserFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const category = targetCategoryForNewFile;
    let uploaded = 0;

    for (const file of Array.from(fileList)) {
      try {
        const content = await file.text();
        await saveFile({ category, name: file.name, content });
        uploaded += 1;
      } catch (err) {
        notify(`${file.name}: ${err instanceof Error ? err.message : 'Gagal upload'}`, 'err');
      }
    }

    if (uploaded > 0) {
      await Promise.all([loadCategories(), loadFiles()]);
      notify(`${uploaded} file berhasil di-upload ke ${category}.`);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    await uploadBrowserFiles(event.dataTransfer.files);
  };

  const coreCategories = categories.filter((c) => c.group === 'core');
  const libraryCategories = categories.filter((c) => c.group === 'library');
  const totalCount = categories.reduce((sum, c) => sum + c.count, 0);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Topbar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
            <FileCode2 className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-tight">Agent Ops Hub</h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              Repo Skills, Agents, MCP &amp; Report (.md / .json)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".md,.json,.txt,.yaml,.yml"
            onChange={(e) => uploadBrowserFiles(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload
          </button>
          <button
            type="button"
            onClick={() => exportCategoryBundle(selectedCategory)}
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

      {/* Optional inline create file bar */}
      {showNewFile ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs">
          <span>
            Buat di <strong>{targetCategoryForNewFile}</strong>:
          </span>
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateFile()}
            placeholder="contoh: api-auth-skill.md atau figma-mcp.json"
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

      {/* Main 3-pane layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Sidebar: categories */}
        <aside className="flex w-56 shrink-0 flex-col overflow-y-auto border-r border-[var(--border)] bg-[var(--surface)] p-3">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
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

          <p className="mt-2 mb-1 px-2 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Core Repo
          </p>
          {coreCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                selectedCategory === cat.id
                  ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
              }`}
            >
              <span className="truncate">{cat.label.replace(' (Core)', '')}</span>
              <span className="tabular-nums opacity-75">{cat.count}</span>
            </button>
          ))}

          <div className="mt-4 mb-1 flex items-center justify-between px-2">
            <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Job Library
            </span>
            <button
              type="button"
              onClick={() => setShowNewRole((v) => !v)}
              aria-label="Tambah role baru"
              className="cursor-pointer rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {showNewRole ? (
            <div className="mb-2 flex gap-1 px-1">
              <input
                type="text"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateCategory()}
                placeholder="nama-role"
                className="h-7 min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 text-xs"
              />
              <button
                type="button"
                onClick={handleCreateCategory}
                className="h-7 cursor-pointer rounded bg-[var(--accent)] px-2 text-xs font-medium text-white"
              >
                +
              </button>
            </div>
          ) : null}

          {libraryCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                selectedCategory === cat.id
                  ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
              }`}
            >
              <span className="truncate">{cat.label}</span>
              <span className="tabular-nums opacity-75">{cat.count}</span>
            </button>
          ))}
        </aside>

        {/* Middle: file list with drag-and-drop upload */}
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
                Lepas file .md / .json di sini untuk upload ke {targetCategoryForNewFile}
              </div>
            ) : null}

            {loadingFiles ? (
              <p className="p-4 text-center text-xs text-[var(--text-muted)]">Memuat...</p>
            ) : files.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--text-muted)]">
                Belum ada file. Klik <strong>File Baru</strong> atau drag &amp; drop file ke sini.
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
                          <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                            {item.category} · {formatBytes(item.size)}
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
                Semua perubahan tersimpan permanen di <strong>Supabase Postgres</strong> dan bisa
                diakses 24/7 oleh tim yang terdaftar.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 rounded bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                    {activeFile.category}/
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
                    onClick={handleDelete}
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
