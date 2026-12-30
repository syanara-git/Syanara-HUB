import { useMemo, useRef, useState, type DragEvent, type InputHTMLAttributes } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderUp,
  Upload,
  X,
} from 'lucide-react';
import {
  isSupportedUploadFile,
  shouldIgnoreRelativePath,
  uploadFolderTree,
  type BlastUploadEntry,
} from './api';
import type { CategoryItem, UploadResultItem } from './types';

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (success: (f: File) => void, error?: () => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: FileSystemEntryLike[]) => void, error?: () => void) => void;
  };
}

async function readEntryRecursively(
  entry: FileSystemEntryLike,
  prefix = '',
): Promise<BlastUploadEntry[]> {
  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (file) => {
          const relativePath = prefix ? `${prefix}/${file.name}` : file.name;
          resolve([{ file, relativePath }]);
        },
        () => resolve([]),
      );
    });
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allEntries: FileSystemEntryLike[] = [];

    const readBatch = () =>
      new Promise<FileSystemEntryLike[]>((resolve) => {
        reader.readEntries(
          (batch) => resolve(batch),
          () => resolve([]),
        );
      });

    while (true) {
      const batch = await readBatch();
      if (batch.length === 0) break;
      allEntries.push(...batch);
    }

    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const nested = await Promise.all(
      allEntries.map((child) => readEntryRecursively(child, nextPrefix)),
    );
    return nested.flat();
  }

  return [];
}

export async function extractDroppedEntries(dataTransfer: DataTransfer): Promise<BlastUploadEntry[]> {
  const items = Array.from(dataTransfer.items || []);
  const results: BlastUploadEntry[] = [];

  const withEntry = items
    .map((item) => {
      const getAsEntry = (item as unknown as { webkitGetAsEntry?: () => FileSystemEntryLike | null })
        .webkitGetAsEntry;
      return getAsEntry ? getAsEntry.call(item) : null;
    })
    .filter((entry): entry is FileSystemEntryLike => Boolean(entry));

  if (withEntry.length > 0) {
    const nested = await Promise.all(withEntry.map((entry) => readEntryRecursively(entry)));
    results.push(...nested.flat());
    return results;
  }

  for (const file of Array.from(dataTransfer.files || [])) {
    results.push({ file, relativePath: file.name });
  }
  return results;
}

interface BlastUploadModalProps {
  open: boolean;
  categories: CategoryItem[];
  defaultTargetId: string;
  initialEntries: BlastUploadEntry[];
  onClose: () => void;
  onComplete: (summaryText: string) => Promise<void>;
}

export function BlastUploadModal({
  open,
  categories,
  defaultTargetId,
  initialEntries,
  onClose,
  onComplete,
}: BlastUploadModalProps) {
  const [targetId, setTargetId] = useState(defaultTargetId);
  const [includeRootFolder, setIncludeRootFolder] = useState(true);
  const [rawEntries, setRawEntries] = useState<BlastUploadEntry[]>(initialEntries);
  const [dragging, setDragging] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null,
  );
  const [results, setResults] = useState<UploadResultItem[] | null>(null);
  const [foldersCreated, setFoldersCreated] = useState(0);

  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Build readable folder path options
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

  // Filter supported entries & compute folder paths preview
  const { readyEntries, skippedCount, folderPreview } = useMemo(() => {
    const ready: BlastUploadEntry[] = [];
    let skipped = 0;
    const folders = new Set<string>();

    for (const item of rawEntries) {
      const normalized = item.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (shouldIgnoreRelativePath(normalized)) {
        skipped += 1;
        continue;
      }

      const parts = normalized.split('/').filter(Boolean);
      const filename = parts[parts.length - 1] || item.file.name;
      if (!isSupportedUploadFile(filename)) {
        skipped += 1;
        continue;
      }

      let finalParts = parts;
      if (!includeRootFolder && parts.length > 1) {
        finalParts = parts.slice(1);
      }

      const finalPath = finalParts.join('/');
      ready.push({ file: item.file, relativePath: finalPath });

      const dirParts = finalParts.slice(0, -1);
      let acc = '';
      for (const seg of dirParts) {
        acc = acc ? `${acc}/${seg}` : seg;
        folders.add(acc);
      }
    }

    return {
      readyEntries: ready,
      skippedCount: skipped,
      folderPreview: Array.from(folders).sort((a, b) => a.localeCompare(b)),
    };
  }, [rawEntries, includeRootFolder]);

  if (!open) return null;

  const appendEntries = (entries: BlastUploadEntry[]) => {
    if (entries.length === 0) return;
    setRawEntries((prev) => [...prev, ...entries]);
    setResults(null);
    setProgress(null);
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const extracted = await extractDroppedEntries(event.dataTransfer);
    appendEntries(extracted);
  };

  const handleStartUpload = async () => {
    if (readyEntries.length === 0 || !targetId) return;
    setUploading(true);
    setResults(null);
    setFoldersCreated(0);
    setProgress({ done: 0, total: readyEntries.length, label: 'Menyiapkan struktur folder...' });

    try {
      const summary = await uploadFolderTree({
        rootCategoryId: targetId,
        entries: readyEntries,
        existingCategories: categories,
        onProgress: (done, total, currentLabel) => {
          setProgress({ done, total, label: currentLabel });
        },
      });
      setResults(summary.results);
      setFoldersCreated(summary.foldersCreated);
      const okCount = summary.results.filter((r) => r.ok).length;
      await onComplete(
        `Blast selesai: ${okCount}/${summary.results.length} file, ${summary.foldersCreated} folder baru dibuat.`,
      );
    } finally {
      setUploading(false);
    }
  };

  const dirInputProps = {
    webkitdirectory: '',
    directory: '',
  } as InputHTMLAttributes<HTMLInputElement>;

  const pct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Blast Upload File &amp; Folder</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Upload 1 folder penuh sekaligus — subfolder dibuat otomatis mengikuti struktur asli.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
          <label className="flex flex-col gap-1 text-xs font-medium">
            Folder Induk Tujuan
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
            >
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.path}
                </option>
              ))}
            </select>
          </label>

          {/* Dropzone + dual picker buttons */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center gap-3 rounded-lg border border-dashed p-5 text-center transition ${
              dragging
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--border)] bg-[var(--bg)]'
            }`}
          >
            <FolderUp className="h-6 w-6 text-[var(--accent)]" />
            <p className="text-xs text-[var(--text-muted)]">
              Drag &amp; drop <strong>folder</strong> atau <strong>banyak file</strong> ke sini
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <input
                ref={folderInputRef}
                type="file"
                multiple
                {...dirInputProps}
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []).map((file) => ({
                    file,
                    relativePath:
                      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
                      file.name,
                  }));
                  appendEntries(picked);
                  if (folderInputRef.current) folderInputRef.current.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <FolderUp className="h-3.5 w-3.5" />
                Pilih Folder
              </button>

              <input
                ref={filesInputRef}
                type="file"
                multiple
                accept=".md,.json,.txt,.yaml,.yml"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []).map((file) => ({
                    file,
                    relativePath: file.name,
                  }));
                  appendEntries(picked);
                  if (filesInputRef.current) filesInputRef.current.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => filesInputRef.current?.click()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:bg-[var(--surface-muted)]"
              >
                <Upload className="h-3.5 w-3.5" />
                Pilih File
              </button>
            </div>
          </div>

          {rawEntries.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-muted)]">
                  <input
                    type="checkbox"
                    checked={includeRootFolder}
                    onChange={(e) => setIncludeRootFolder(e.target.checked)}
                  />
                  Ikut buat folder terluar dari folder yang dipilih
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRawEntries([]);
                    setResults(null);
                    setProgress(null);
                  }}
                  className="cursor-pointer text-[var(--danger)] hover:underline"
                >
                  Kosongkan
                </button>
              </div>

              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-[11px]">
                <p className="font-medium text-[var(--text)]">
                  {readyEntries.length} file siap upload · {folderPreview.length} folder terdeteksi
                  {skippedCount > 0 ? ` · ${skippedCount} dilewati (non-teks/junk)` : ''}
                </p>
                {folderPreview.length > 0 ? (
                  <div className="mt-1.5 max-h-20 overflow-y-auto font-mono text-[10px] text-[var(--text-muted)]">
                    {folderPreview.map((dir) => (
                      <div key={dir}>📁 {dir}/</div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="max-h-36 overflow-y-auto rounded-lg border border-[var(--border)] divide-y divide-[var(--border)]">
                {readyEntries.map((entry, idx) => (
                  <div
                    key={`${entry.relativePath}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]"
                  >
                    <span className="truncate font-mono">{entry.relativePath}</span>
                  </div>
                ))}
              </div>
            </>
          ) : null}

          {progress ? (
            <div className="flex flex-col gap-1 text-[11px]">
              <div className="flex items-center justify-between text-[var(--text-muted)]">
                <span className="truncate">{progress.label}</span>
                <span className="tabular-nums">
                  {progress.done}/{progress.total} ({pct}%)
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full bg-[var(--accent)] transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          ) : null}

          {results ? (
            <div className="rounded-lg border border-[var(--border)] p-3 text-xs">
              <p className="mb-1.5 font-medium">
                Selesai: {results.filter((r) => r.ok).length}/{results.length} file berhasil ·{' '}
                {foldersCreated} folder baru dibuat
              </p>
              <div className="max-h-28 space-y-1 overflow-y-auto text-[11px]">
                {results.map((res, idx) => (
                  <div key={`${res.name}-${idx}`} className="flex items-center gap-1.5">
                    {res.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                    )}
                    <span className="truncate font-mono">{res.name}</span>
                    {res.error ? (
                      <span className="text-[var(--danger)]">— {res.error}</span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 cursor-pointer rounded-lg border border-[var(--border)] px-3 text-xs"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={uploading || readyEntries.length === 0}
            onClick={handleStartUpload}
            className="h-8 cursor-pointer rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {uploading
              ? 'Mengupload...'
              : `Blast Upload (${readyEntries.length} file)`}
          </button>
        </div>
      </div>
    </div>
  );
}
