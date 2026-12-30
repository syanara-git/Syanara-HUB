import { supabase } from './supabase';
import type { CategoryItem, FileDetail, FileSummary, GraphDoc, UploadResultItem } from './types';

const ALLOWED_EXTS = ['.md', '.json', '.txt', '.yaml', '.yml'];

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toLabel(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function validateFilename(name: string): void {
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    throw new Error('Nama file tidak boleh mengandung slash atau "..".');
  }
  const lower = trimmed.toLowerCase();
  if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
    throw new Error('Ekstensi harus .md, .json, .txt, .yaml, atau .yml.');
  }
}

export function collectDescendantIds(categories: CategoryItem[], rootId: string): string[] {
  const result: string[] = [rootId];
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const cat of categories) {
      if (cat.parentId === current && !result.includes(cat.id)) {
        result.push(cat.id);
        queue.push(cat.id);
      }
    }
  }
  return result;
}

export async function checkMembership(email: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('ops_members')
    .select('email')
    .eq('email', email.trim().toLowerCase())
    .maybeSingle();

  if (error) return false;
  return Boolean(data);
}

export async function fetchCategories(): Promise<{ categories: CategoryItem[] }> {
  const [catRes, fileRes] = await Promise.all([
    supabase
      .from('ops_categories')
      .select('id, label, group_name, parent_id')
      .order('group_name', { ascending: true })
      .order('label', { ascending: true }),
    supabase.from('ops_files').select('category_id'),
  ]);

  if (catRes.error) throw new Error(catRes.error.message);
  if (fileRes.error) throw new Error(fileRes.error.message);

  const counts = new Map<string, number>();
  for (const row of fileRes.data || []) {
    counts.set(row.category_id, (counts.get(row.category_id) || 0) + 1);
  }

  const categories: CategoryItem[] = (catRes.data || []).map((row) => ({
    id: row.id,
    label: row.label,
    group: row.group_name === 'core' ? 'core' : 'library',
    parentId: row.parent_id ?? null,
    count: counts.get(row.id) || 0,
  }));

  return { categories };
}

export async function createCategory(params: {
  name: string;
  parentId?: string | null;
  group?: 'core' | 'library';
}): Promise<CategoryItem> {
  const label = params.name.trim();
  const slug = sanitizeSlug(label);
  if (!slug || !label) throw new Error('Nama folder tidak valid.');

  const parentId = params.parentId || null;
  const id = parentId ? `${parentId}/${slug}` : `${params.group === 'core' ? 'core' : 'library'}/${slug}`;

  const { data: existing } = await supabase
    .from('ops_categories')
    .select('id')
    .eq('id', id)
    .maybeSingle();

  if (existing) {
    throw new Error(`Folder "${label}" sudah ada di lokasi ini.`);
  }

  const groupName = params.group === 'core' ? 'core' : 'library';
  const { error } = await supabase.from('ops_categories').insert({
    id,
    label,
    group_name: groupName,
    parent_id: parentId,
  });

  if (error) throw new Error(error.message);

  return {
    id,
    label,
    group: groupName,
    parentId,
    count: 0,
  };
}

export async function renameCategory(id: string, newLabel: string): Promise<void> {
  const label = newLabel.trim();
  if (!label) throw new Error('Nama folder tidak boleh kosong.');

  const { error } = await supabase
    .from('ops_categories')
    .update({ label })
    .eq('id', id);

  if (error) throw new Error(error.message);
}

export async function deleteCategory(id: string): Promise<void> {
  const { error } = await supabase
    .from('ops_categories')
    .delete()
    .eq('id', id);

  if (error) throw new Error(error.message);
}

export async function fetchFiles(
  categoryIds: string[] | 'all',
  q: string,
  ext: string,
  categoryMap?: Map<string, string>,
): Promise<{ files: FileSummary[] }> {
  let query = supabase
    .from('ops_files')
    .select('name, category_id, content, ext, size_bytes, updated_at')
    .order('updated_at', { ascending: false });

  if (categoryIds !== 'all') {
    if (categoryIds.length === 0) return { files: [] };
    query = query.in('category_id', categoryIds);
  }
  if (ext !== 'all') {
    query = query.eq('ext', ext.toLowerCase());
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const keyword = q.trim().toLowerCase();
  const files: FileSummary[] = [];

  for (const row of data || []) {
    if (
      keyword &&
      !row.name.toLowerCase().includes(keyword) &&
      !row.content.toLowerCase().includes(keyword)
    ) {
      continue;
    }

    const preview = row.content
      .replace(/^#+\s*/gm, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    files.push({
      name: row.name,
      category: row.category_id,
      categoryLabel:
        categoryMap?.get(row.category_id) ||
        toLabel(row.category_id.split('/').pop() || row.category_id),
      ext: row.ext || '',
      size: row.size_bytes || 0,
      updatedAt: row.updated_at,
      preview,
    });
  }

  return { files };
}

export async function fetchFile(category: string, name: string): Promise<FileDetail> {
  const { data, error } = await supabase
    .from('ops_files')
    .select('name, category_id, content, ext, size_bytes, updated_at')
    .eq('category_id', category)
    .eq('name', name)
    .single();

  if (error) throw new Error(error.message);

  return {
    name: data.name,
    category: data.category_id,
    ext: data.ext || '',
    size: data.size_bytes || 0,
    updatedAt: data.updated_at,
    content: data.content,
  };
}

export async function saveFile(payload: {
  category: string;
  name: string;
  previousName?: string;
  content: string;
}): Promise<Omit<FileDetail, 'content'>> {
  const name = payload.name.trim();
  validateFilename(name);

  const { data, error } = await supabase
    .from('ops_files')
    .upsert(
      {
        category_id: payload.category,
        name,
        content: payload.content,
      },
      { onConflict: 'category_id,name' },
    )
    .select('name, category_id, ext, size_bytes, updated_at')
    .single();

  if (error) throw new Error(error.message);

  if (payload.previousName && payload.previousName !== name) {
    await supabase
      .from('ops_files')
      .delete()
      .eq('category_id', payload.category)
      .eq('name', payload.previousName);
  }

  return {
    name: data.name,
    category: data.category_id,
    ext: data.ext || '',
    size: data.size_bytes || 0,
    updatedAt: data.updated_at,
  };
}

export async function uploadMultipleFiles(
  category: string,
  fileList: File[],
): Promise<UploadResultItem[]> {
  const results: UploadResultItem[] = [];
  for (const file of fileList) {
    try {
      validateFilename(file.name);
      const content = await file.text();
      await saveFile({ category, name: file.name, content });
      results.push({ name: file.name, ok: true });
    } catch (err) {
      results.push({
        name: file.name,
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal upload',
      });
    }
  }
  return results;
}

export interface BlastUploadEntry {
  file: File;
  relativePath: string; // e.g. "payment-gateway/midtrans/webhook.md"
}

export interface BlastUploadSummary {
  foldersCreated: number;
  results: UploadResultItem[];
}

const IGNORED_SEGMENTS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__']);

export function isSupportedUploadFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
}

export function shouldIgnoreRelativePath(relativePath: string): boolean {
  const parts = relativePath.split(/[\\/]+/).filter(Boolean);
  return parts.some((p) => IGNORED_SEGMENTS.has(p) || p === '.DS_Store' || p === 'Thumbs.db');
}

export async function uploadFolderTree(params: {
  rootCategoryId: string;
  entries: BlastUploadEntry[];
  existingCategories: CategoryItem[];
  onProgress?: (done: number, total: number, currentLabel: string) => void;
}): Promise<BlastUploadSummary> {
  const { rootCategoryId, entries, existingCategories, onProgress } = params;

  const knownIds = new Set(existingCategories.map((c) => c.id));
  const rootCat = existingCategories.find((c) => c.id === rootCategoryId);
  const rootGroup: 'core' | 'library' = rootCat?.group === 'core' ? 'core' : 'library';
  let foldersCreated = 0;

  const ensureFolderPath = async (segments: string[]): Promise<string> => {
    let parentId = rootCategoryId;
    for (const rawSeg of segments) {
      const label = rawSeg.trim();
      const slug = sanitizeSlug(label);
      if (!slug) continue;
      const nextId = `${parentId}/${slug}`;

      if (!knownIds.has(nextId)) {
        const { error } = await supabase.from('ops_categories').upsert(
          {
            id: nextId,
            label,
            group_name: rootGroup,
            parent_id: parentId,
          },
          { onConflict: 'id', ignoreDuplicates: true },
        );
        if (error) throw new Error(`Gagal buat folder "${label}": ${error.message}`);
        knownIds.add(nextId);
        foldersCreated += 1;
      }
      parentId = nextId;
    }
    return parentId;
  };

  const results: UploadResultItem[] = [];
  const total = entries.length;

  for (let i = 0; i < total; i += 1) {
    const entry = entries[i];
    const normalized = entry.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = normalized.split('/').filter(Boolean);
    const filename = parts.pop() || entry.file.name;

    onProgress?.(i, total, normalized);

    try {
      validateFilename(filename);
      const targetCategoryId = await ensureFolderPath(parts);
      const content = await entry.file.text();
      await saveFile({ category: targetCategoryId, name: filename, content });
      results.push({ name: normalized, ok: true });
    } catch (err) {
      results.push({
        name: normalized,
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal upload',
      });
    }
  }

  onProgress?.(total, total, 'Selesai');
  return { foldersCreated, results };
}

export async function deleteFile(category: string, name: string): Promise<{ deleted: boolean }> {
  const { error } = await supabase
    .from('ops_files')
    .delete()
    .eq('category_id', category)
    .eq('name', name);

  if (error) throw new Error(error.message);
  return { deleted: true };
}

function triggerBrowserDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function downloadSingleFile(category: string, name: string): Promise<void> {
  const detail = await fetchFile(category, name);
  const mime = name.toLowerCase().endsWith('.json')
    ? 'application/json;charset=utf-8'
    : 'text/markdown;charset=utf-8';
  triggerBrowserDownload(detail.name, detail.content, mime);
}

export async function fetchGraphDocs(): Promise<GraphDoc[]> {
  const { data, error } = await supabase
    .from('ops_files')
    .select('category_id, name, content, size_bytes');

  if (error) throw new Error(error.message);

  return (data || []).map((row) => ({
    id: `file:${row.category_id}/${row.name}`,
    name: row.name,
    category: row.category_id,
    content: row.content,
    size: row.size_bytes || 0,
  }));
}

export async function exportCategoryBundle(
  categoryIds: string[] | 'all',
  bundleName: string,
): Promise<void> {
  let query = supabase
    .from('ops_files')
    .select('category_id, name, updated_at, content')
    .order('category_id', { ascending: true })
    .order('name', { ascending: true });

  if (categoryIds !== 'all') {
    query = query.in('category_id', categoryIds);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const files = (data || []).map((row) => ({
    category: row.category_id,
    name: row.name,
    updatedAt: row.updated_at,
    content: row.content,
  }));

  const slug = sanitizeSlug(bundleName) || 'all';
  const payload = JSON.stringify(
    { exportedAt: new Date().toISOString(), count: files.length, files },
    null,
    2,
  );
  triggerBrowserDownload(`agent-ops-${slug}-bundle.json`, payload, 'application/json;charset=utf-8');
}
