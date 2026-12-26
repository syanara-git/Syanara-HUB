export interface CategoryItem {
  id: string;
  label: string;
  group: 'core' | 'library';
  parentId: string | null;
  count: number;
}

export interface FileSummary {
  name: string;
  category: string;
  categoryLabel: string;
  ext: string;
  size: number;
  updatedAt: string;
  preview: string;
}

export interface FileDetail {
  name: string;
  category: string;
  ext: string;
  size: number;
  updatedAt: string;
  content: string;
}

export interface UploadResultItem {
  name: string;
  ok: boolean;
  error?: string;
}

export interface GraphDoc {
  id: string;
  name: string;
  category: string;
  content: string;
  size: number;
}
