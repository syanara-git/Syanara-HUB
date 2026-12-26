export interface CategoryItem {
  id: string;
  label: string;
  group: 'core' | 'library';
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
