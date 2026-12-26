import { supabase } from './supabase';
import type { CategoryItem, FileDetail, FileSummary } from './types';

const ALLOWED_EXTS = ['.md', '.json', '.txt', '.yaml', '.yml'];

function toLabel(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function validateFilename(name: string): void {
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    throw new Error('Nama file tidak boleh mengandung slash atau "..".');
  }
  const lower = trimmed.toLowerCase();
  if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
    throw new Error('Ekstensi harus .md, .json, .txt, .yaml, atau .yml.');
  }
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
      .select('id, label, group_name')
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
    count: counts.get(row.id) || 0,
  }));

  return { categories };
}

export async function createCategory(rawName: string): Promise<{ id: string; label: string }> {
  const slug = sanitizeSlug(rawName);
  if (!slug) throw new Error('Nama kategori tidak valid.');

  const id = `library/${slug}`;
  const label = toLabel(slug);

  const { error } = await supabase
    .from('ops_categories')
    .upsert({ id, label, group_name: 'library' }, { onConflict: 'id' });

  if (error) throw new Error(error.message);

  const readmeContent = `# ${label} Library\n\nSimpan file .md skill, prompt, report, atau config MCP untuk role **${label}** di folder ini.\n`;
  await supabase
    .from('ops_files')
    .upsert({ category_id: id, name: 'README.md', content: readmeContent }, { onConflict: 'category_id,name', ignoreDuplicates: true });

  return { id, label };
}

export async function fetchFiles(
  category: string,
  q: string,
  ext: string,
): Promise<{ files: FileSummary[] }> {
  let query = supabase
    .from('ops_files')
    .select('name, category_id, content, ext, size_bytes, updated_at')
    .order('updated_at', { ascending: false });

  if (category !== 'all') {
    query = query.eq('category_id', category);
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
      categoryLabel: toLabel(row.category_id.replace(/^library\//, '')),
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

export async function exportCategoryBundle(category: string): Promise<void> {
  let query = supabase
    .from('ops_files')
    .select('category_id, name, updated_at, content')
    .order('category_id', { ascending: true })
    .order('name', { ascending: true });

  if (category !== 'all') {
    query = query.eq('category_id', category);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const files = (data || []).map((row) => ({
    category: row.category_id,
    name: row.name,
    updatedAt: row.updated_at,
    content: row.content,
  }));

  const slug = sanitizeSlug(category) || 'all';
  const payload = JSON.stringify(
    { exportedAt: new Date().toISOString(), count: files.length, files },
    null,
    2,
  );
  triggerBrowserDownload(`agent-ops-${slug}-bundle.json`, payload, 'application/json;charset=utf-8');
}
