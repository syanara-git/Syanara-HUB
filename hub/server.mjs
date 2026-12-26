import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const LIBRARY_ROOT = path.join(REPO_ROOT, 'library');
const DIST_DIR = path.join(__dirname, 'dist');

const HOST = '0.0.0.0';
const PORT = Number(process.env.HUB_PORT || 4177);
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTS = new Set(['.md', '.json', '.txt', '.yaml', '.yml']);

const CORE_CATEGORIES = [
  { id: 'agents', label: 'Agents (Core)', group: 'core', dir: path.join(REPO_ROOT, 'agents') },
  { id: 'skills', label: 'Skills (Core)', group: 'core', dir: path.join(REPO_ROOT, 'skills') },
  { id: 'mcp', label: 'MCP (Core)', group: 'core', dir: path.join(REPO_ROOT, 'mcp') },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.yaml': 'application/yaml; charset=utf-8',
  '.yml': 'application/yaml; charset=utf-8',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function toLabel(slug) {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function sanitizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isValidFilename(name) {
  if (!name || typeof name !== 'string') return false;
  if (name.includes('/') || name.includes('\\') || name.includes('..') || name.includes('\0')) {
    return false;
  }
  const ext = path.extname(name).toLowerCase();
  return ALLOWED_EXTS.has(ext);
}

async function ensureLibraryDir() {
  await fs.mkdir(LIBRARY_ROOT, { recursive: true });
}

async function getCategories() {
  await ensureLibraryDir();
  const list = [...CORE_CATEGORIES];

  const entries = await fs.readdir(LIBRARY_ROOT, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    list.push({
      id: `library/${entry.name}`,
      label: toLabel(entry.name),
      group: 'library',
      dir: path.join(LIBRARY_ROOT, entry.name),
    });
  }

  const enriched = await Promise.all(
    list.map(async (cat) => {
      try {
        const files = await fs.readdir(cat.dir, { withFileTypes: true });
        const count = files.filter((f) => f.isFile() && isValidFilename(f.name)).length;
        return { id: cat.id, label: cat.label, group: cat.group, count };
      } catch {
        return { id: cat.id, label: cat.label, group: cat.group, count: 0 };
      }
    }),
  );

  return enriched;
}

async function resolveCategoryDir(categoryId) {
  if (!categoryId || typeof categoryId !== 'string') return null;
  const core = CORE_CATEGORIES.find((c) => c.id === categoryId);
  if (core) return core.dir;

  if (!categoryId.startsWith('library/')) return null;
  const slug = categoryId.slice('library/'.length);
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) return null;

  const target = path.resolve(LIBRARY_ROOT, slug);
  if (!target.startsWith(LIBRARY_ROOT + path.sep)) return null;
  return target;
}

async function readBodyJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new Error('Payload too large (max 5 MB).');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf-8');
  return text ? JSON.parse(text) : {};
}

async function listFilesForCategory(categoryId, query, extFilter) {
  const categories = await getCategories();
  const targets =
    categoryId === 'all'
      ? categories
      : categories.filter((c) => c.id === categoryId);

  const q = String(query || '').trim().toLowerCase();
  const ext = String(extFilter || '').trim().toLowerCase();
  const results = [];

  for (const cat of targets) {
    const dir = await resolveCategoryDir(cat.id);
    if (!dir) continue;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile() || !isValidFilename(entry.name)) continue;
      const fileExt = path.extname(entry.name).toLowerCase();
      if (ext && ext !== 'all' && fileExt !== ext) continue;

      const fullPath = path.join(dir, entry.name);
      const stat = await fs.stat(fullPath);
      const raw = await fs.readFile(fullPath, 'utf-8');
      const preview = raw
        .replace(/^#+\s*/gm, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);

      if (q && !entry.name.toLowerCase().includes(q) && !raw.toLowerCase().includes(q)) {
        continue;
      }

      results.push({
        name: entry.name,
        category: cat.id,
        categoryLabel: cat.label,
        ext: fileExt,
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
        preview,
      });
    }
  }

  return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function serveStatic(req, res, pathname) {
  let filePath = path.join(DIST_DIR, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
  } catch {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Hub build not found. Run "npm run build" inside hub/.');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const { pathname, searchParams } = url;

  try {
    if (pathname === '/api/categories' && req.method === 'GET') {
      const categories = await getCategories();
      return sendJson(res, 200, { categories });
    }

    if (pathname === '/api/categories' && req.method === 'POST') {
      const body = await readBodyJson(req);
      const slug = sanitizeSlug(body.name);
      if (!slug) return sendError(res, 400, 'Nama kategori tidak valid.');

      const dir = path.join(LIBRARY_ROOT, slug);
      await fs.mkdir(dir, { recursive: true });
      const readmePath = path.join(dir, 'README.md');
      try {
        await fs.access(readmePath);
      } catch {
        await fs.writeFile(
          readmePath,
          `# ${toLabel(slug)} Library\n\nSimpan file .md skill, prompt, report, atau config MCP untuk role **${toLabel(slug)}** di folder ini.\n`,
          'utf-8',
        );
      }
      return sendJson(res, 201, { id: `library/${slug}`, label: toLabel(slug), group: 'library' });
    }

    if (pathname === '/api/files' && req.method === 'GET') {
      const category = searchParams.get('category') || 'all';
      const query = searchParams.get('q') || '';
      const ext = searchParams.get('ext') || 'all';
      const files = await listFilesForCategory(category, query, ext);
      return sendJson(res, 200, { files });
    }

    if (pathname === '/api/file' && req.method === 'GET') {
      const category = searchParams.get('category') || '';
      const name = searchParams.get('name') || '';
      const dir = await resolveCategoryDir(category);
      if (!dir || !isValidFilename(name)) {
        return sendError(res, 400, 'Kategori atau nama file tidak valid.');
      }

      const fullPath = path.join(dir, name);
      const content = await fs.readFile(fullPath, 'utf-8');
      const stat = await fs.stat(fullPath);
      return sendJson(res, 200, {
        name,
        category,
        ext: path.extname(name).toLowerCase(),
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
        content,
      });
    }

    if (pathname === '/api/file' && req.method === 'PUT') {
      const body = await readBodyJson(req);
      const category = String(body.category || '');
      const name = String(body.name || '').trim();
      const previousName = body.previousName ? String(body.previousName).trim() : null;
      const content = typeof body.content === 'string' ? body.content : '';

      const dir = await resolveCategoryDir(category);
      if (!dir || !isValidFilename(name)) {
        return sendError(
          res,
          400,
          'Nama file harus memakai ekstensi .md, .json, .txt, .yaml, atau .yml tanpa slash.',
        );
      }

      await fs.mkdir(dir, { recursive: true });
      const targetPath = path.join(dir, name);
      await fs.writeFile(targetPath, content, 'utf-8');

      if (previousName && previousName !== name && isValidFilename(previousName)) {
        try {
          await fs.unlink(path.join(dir, previousName));
        } catch {
          // ignore if previous file was already removed
        }
      }

      const stat = await fs.stat(targetPath);
      return sendJson(res, 200, {
        name,
        category,
        ext: path.extname(name).toLowerCase(),
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }

    if (pathname === '/api/file' && req.method === 'DELETE') {
      const category = searchParams.get('category') || '';
      const name = searchParams.get('name') || '';
      const dir = await resolveCategoryDir(category);
      if (!dir || !isValidFilename(name)) {
        return sendError(res, 400, 'Kategori atau nama file tidak valid.');
      }

      await fs.unlink(path.join(dir, name));
      return sendJson(res, 200, { deleted: true, category, name });
    }

    if (pathname === '/api/download' && req.method === 'GET') {
      const category = searchParams.get('category') || '';
      const name = searchParams.get('name') || '';
      const dir = await resolveCategoryDir(category);
      if (!dir || !isValidFilename(name)) {
        return sendError(res, 400, 'Kategori atau nama file tidak valid.');
      }

      const fullPath = path.join(dir, name);
      const data = await fs.readFile(fullPath);
      const ext = path.extname(name).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${name.replace(/"/g, '')}"`,
      });
      res.end(data);
      return;
    }

    if (pathname === '/api/export' && req.method === 'GET') {
      const category = searchParams.get('category') || 'all';
      const files = await listFilesForCategory(category, '', 'all');
      const bundle = [];
      for (const file of files) {
        const dir = await resolveCategoryDir(file.category);
        if (!dir) continue;
        const content = await fs.readFile(path.join(dir, file.name), 'utf-8');
        bundle.push({
          category: file.category,
          name: file.name,
          updatedAt: file.updatedAt,
          content,
        });
      }
      const slug = sanitizeSlug(category) || 'all';
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="agent-ops-${slug}-bundle.json"`,
      });
      res.end(JSON.stringify({ exportedAt: new Date().toISOString(), count: bundle.length, files: bundle }, null, 2));
      return;
    }

    if (pathname.startsWith('/api/')) {
      return sendError(res, 404, 'Endpoint API tidak ditemukan.');
    }

    return serveStatic(req, res, pathname);
  } catch (err) {
    const status = err?.code === 'ENOENT' ? 404 : 500;
    return sendError(res, status, err?.message || 'Internal server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Agent Ops Hub running at http://${HOST}:${PORT}`);
  console.log(`Managing repository: ${REPO_ROOT}`);
});
