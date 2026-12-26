import type { CategoryItem, FileDetail, FileSummary } from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Request failed');
  }
  return data as T;
}

export function fetchCategories(): Promise<{ categories: CategoryItem[] }> {
  return requestJson('/api/categories');
}

export function createCategory(name: string): Promise<{ id: string; label: string }> {
  return requestJson('/api/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
}

export function fetchFiles(
  category: string,
  q: string,
  ext: string,
): Promise<{ files: FileSummary[] }> {
  const params = new URLSearchParams({ category, q, ext });
  return requestJson(`/api/files?${params.toString()}`);
}

export function fetchFile(category: string, name: string): Promise<FileDetail> {
  const params = new URLSearchParams({ category, name });
  return requestJson(`/api/file?${params.toString()}`);
}

export function saveFile(payload: {
  category: string;
  name: string;
  previousName?: string;
  content: string;
}): Promise<Omit<FileDetail, 'content'>> {
  return requestJson('/api/file', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteFile(category: string, name: string): Promise<{ deleted: boolean }> {
  const params = new URLSearchParams({ category, name });
  return requestJson(`/api/file?${params.toString()}`, { method: 'DELETE' });
}

export function getDownloadUrl(category: string, name: string): string {
  const params = new URLSearchParams({ category, name });
  return `/api/download?${params.toString()}`;
}

export function getExportUrl(category: string): string {
  const params = new URLSearchParams({ category });
  return `/api/export?${params.toString()}`;
}
