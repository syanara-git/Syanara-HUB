import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import {
  Filter,
  Maximize2,
  RotateCcw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { collectDescendantIds, fetchGraphDocs } from './api';
import type { CategoryItem, GraphDoc } from './types';

type NodeKind = 'agent' | 'skill' | 'mcp' | 'library' | 'folder';

interface GraphNode {
  id: string;
  label: string;
  kind: NodeKind;
  category?: string;
  fileName?: string;
  ext?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
}

interface GraphEdge {
  source: string;
  target: string;
  kind: 'link' | 'folder';
}

const NODE_COLORS: Record<NodeKind, string> = {
  agent: '#3b82f6',
  skill: '#10b981',
  mcp: '#f59e0b',
  library: '#a855f7',
  folder: '#64748b',
};

const ALL_KINDS: NodeKind[] = ['agent', 'skill', 'mcp', 'library', 'folder'];

function classifyFile(category: string): NodeKind {
  if (category === 'agents' || category.startsWith('agents/')) return 'agent';
  if (category === 'skills' || category.startsWith('skills/')) return 'skill';
  if (category === 'mcp' || category.startsWith('mcp/') || category === 'library/mcp') return 'mcp';
  return 'library';
}

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

interface BuildFilters {
  visibleKinds: Set<NodeKind>;
  includeFolderEdges: boolean;
  includeLinkEdges: boolean;
  connectedOnly: boolean;
  folderScope: string; // 'all' or category id
  extFilter: string; // 'all' | '.md' | '.json' | '.yaml' | '.txt'
}

function buildGraphData(
  docs: GraphDoc[],
  categories: CategoryItem[],
  filters: BuildFilters,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodeMap = new Map<string, GraphNode>();
  const edgeKeys = new Set<string>();
  const edges: GraphEdge[] = [];

  const allowedCategoryIds =
    filters.folderScope === 'all'
      ? null
      : new Set(collectDescendantIds(categories, filters.folderScope));

  const scopedDocs = docs.filter((doc) => {
    if (allowedCategoryIds && !allowedCategoryIds.has(doc.category)) return false;
    const ext = getExt(doc.name);
    if (filters.extFilter !== 'all' && ext !== filters.extFilter) return false;
    return true;
  });

  const scopedCategories = allowedCategoryIds
    ? categories.filter((c) => allowedCategoryIds.has(c.id))
    : categories;

  const byBasename = new Map<string, string>();
  const byStem = new Map<string, string>();
  const byRelPath = new Map<string, string>();

  for (const doc of scopedDocs) {
    const lowerName = doc.name.toLowerCase();
    const stem = lowerName.replace(/\.[^.]+$/, '');
    const rel = `${doc.category}/${doc.name}`.toLowerCase();
    byBasename.set(lowerName, doc.id);
    byStem.set(stem, doc.id);
    byRelPath.set(rel, doc.id);
    byRelPath.set(rel.replace(/\.[^.]+$/, ''), doc.id);
  }

  const addEdge = (a: string, b: string, kind: 'link' | 'folder') => {
    if (a === b) return;
    if (!nodeMap.has(a) || !nodeMap.has(b)) return;
    const key = a < b ? `${a}__${b}` : `${b}__${a}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source: a, target: b, kind });
  };

  scopedDocs.forEach((doc, idx) => {
    const kind = classifyFile(doc.category);
    if (!filters.visibleKinds.has(kind)) return;
    const angle = (idx / Math.max(scopedDocs.length, 1)) * Math.PI * 2;
    const radius = 190 + (idx % 3) * 45;
    nodeMap.set(doc.id, {
      id: doc.id,
      label: doc.name,
      kind,
      category: doc.category,
      fileName: doc.name,
      ext: getExt(doc.name),
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
      degree: 0,
    });
  });

  if (filters.visibleKinds.has('folder')) {
    scopedCategories.forEach((cat, idx) => {
      const folderNodeId = `folder:${cat.id}`;
      const angle = (idx / Math.max(scopedCategories.length, 1)) * Math.PI * 2;
      nodeMap.set(folderNodeId, {
        id: folderNodeId,
        label: cat.label,
        kind: 'folder',
        category: cat.id,
        x: Math.cos(angle) * 95,
        y: Math.sin(angle) * 95,
        vx: 0,
        vy: 0,
        degree: 0,
      });
    });

    if (filters.includeFolderEdges) {
      for (const cat of scopedCategories) {
        if (cat.parentId) {
          addEdge(`folder:${cat.parentId}`, `folder:${cat.id}`, 'folder');
        }
      }
      for (const doc of scopedDocs) {
        addEdge(`folder:${doc.category}`, doc.id, 'folder');
      }
    }
  }

  if (filters.includeLinkEdges) {
    const wikiRegex = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;
    const mdLinkRegex = /\]\((?:\.\/)?([^)#\s]+\.(?:md|json|yaml|yml|txt))\)/gi;
    const pathRefRegex = /([a-z0-9_/-]+\.(?:md|json|yaml|yml|txt))/gi;

    const resolveRef = (raw: string): string | null => {
      const cleaned = raw.trim().replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
      return (
        byRelPath.get(cleaned) ||
        byBasename.get(cleaned) ||
        byStem.get(cleaned) ||
        byBasename.get(cleaned.split('/').pop() || '') ||
        byStem.get((cleaned.split('/').pop() || '').replace(/\.[^.]+$/, '')) ||
        null
      );
    };

    for (const doc of scopedDocs) {
      if (!nodeMap.has(doc.id)) continue;
      let match: RegExpExecArray | null;

      wikiRegex.lastIndex = 0;
      while ((match = wikiRegex.exec(doc.content)) !== null) {
        const targetId = resolveRef(match[1]);
        if (targetId) addEdge(doc.id, targetId, 'link');
      }

      mdLinkRegex.lastIndex = 0;
      while ((match = mdLinkRegex.exec(doc.content)) !== null) {
        const targetId = resolveRef(match[1]);
        if (targetId) addEdge(doc.id, targetId, 'link');
      }

      pathRefRegex.lastIndex = 0;
      while ((match = pathRefRegex.exec(doc.content)) !== null) {
        const targetId = resolveRef(match[1]);
        if (targetId) addEdge(doc.id, targetId, 'link');
      }
    }
  }

  for (const edge of edges) {
    const s = nodeMap.get(edge.source);
    const t = nodeMap.get(edge.target);
    if (s) s.degree += 1;
    if (t) t.degree += 1;
  }

  let nodes = Array.from(nodeMap.values());
  if (filters.connectedOnly) {
    const activeIds = new Set(nodes.filter((n) => n.degree > 0).map((n) => n.id));
    nodes = nodes.filter((n) => activeIds.has(n.id));
    const filteredEdges = edges.filter(
      (e) => activeIds.has(e.source) && activeIds.has(e.target),
    );
    return { nodes, edges: filteredEdges };
  }

  return { nodes, edges };
}

interface GraphViewProps {
  categories: CategoryItem[];
  dark: boolean;
  onOpenFile: (category: string, name: string) => void;
  onSelectFolder: (categoryId: string) => void;
  onClose: () => void;
}

export function GraphView({
  categories,
  dark,
  onOpenFile,
  onSelectFolder,
  onClose,
}: GraphViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [docs, setDocs] = useState<GraphDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showFilterBar, setShowFilterBar] = useState(true);
  const [visibleKinds, setVisibleKinds] = useState<Set<NodeKind>>(() => new Set(ALL_KINDS));
  const [includeFolderEdges, setIncludeFolderEdges] = useState(true);
  const [includeLinkEdges, setIncludeLinkEdges] = useState(true);
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [folderScope, setFolderScope] = useState('all');
  const [extFilter, setExtFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);

  const nodesRef = useRef<GraphNode[]>([]);
  const edgesRef = useRef<GraphEdge[]>([]);
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef<{
    mode: 'none' | 'pan' | 'node';
    nodeId?: string;
    startX: number;
    startY: number;
    moved: boolean;
  }>({ mode: 'none', startX: 0, startY: 0, moved: false });
  const hoveredIdRef = useRef<string | null>(null);
  const queryRef = useRef('');

  useEffect(() => {
    queryRef.current = query.trim().toLowerCase();
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchGraphDocs()
      .then((res) => {
        if (!cancelled) setDocs(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Gagal memuat graph.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [categories.length]);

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

  const activeFilters = useMemo<BuildFilters>(
    () => ({
      visibleKinds,
      includeFolderEdges,
      includeLinkEdges,
      connectedOnly,
      folderScope,
      extFilter,
    }),
    [visibleKinds, includeFolderEdges, includeLinkEdges, connectedOnly, folderScope, extFilter],
  );

  const hasCustomFilters =
    visibleKinds.size !== ALL_KINDS.length ||
    !includeFolderEdges ||
    !includeLinkEdges ||
    connectedOnly ||
    folderScope !== 'all' ||
    extFilter !== 'all' ||
    query.trim().length > 0;

  const resetFilters = () => {
    setVisibleKinds(new Set(ALL_KINDS));
    setIncludeFolderEdges(true);
    setIncludeLinkEdges(true);
    setConnectedOnly(false);
    setFolderScope('all');
    setExtFilter('all');
    setQuery('');
  };

  const toggleKind = (kind: NodeKind) => {
    setVisibleKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) {
        next.delete(kind);
      } else {
        next.add(kind);
      }
      return next;
    });
  };

  const stats = useMemo(() => {
    const built = buildGraphData(docs, categories, activeFilters);
    nodesRef.current = built.nodes;
    edgesRef.current = built.edges;
    if (selectedNode && !built.nodes.some((n) => n.id === selectedNode.id)) {
      setSelectedNode(null);
    }
    return { nodeCount: built.nodes.length, edgeCount: built.edges.length };
  }, [docs, categories, activeFilters]);

  const resetLayout = () => {
    cameraRef.current = { x: 0, y: 0, zoom: 1 };
    const built = buildGraphData(docs, categories, activeFilters);
    nodesRef.current = built.nodes;
    edgesRef.current = built.edges;
  };

  const adjustZoom = (factor: number) => {
    const cam = cameraRef.current;
    cam.zoom = Math.max(0.35, Math.min(2.8, cam.zoom * factor));
  };

  // Animation & force-directed physics loop
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const nodes = nodesRef.current;
      const edges = edgesRef.current;
      const byId = new Map(nodes.map((n) => [n.id, n]));

      for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j += 1) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy + 16;
          const force = 2600 / distSq;
          const dist = Math.sqrt(distSq);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }

      for (const edge of edges) {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const targetLen = edge.kind === 'folder' ? 115 : 150;
        const pull = (dist - targetLen) * 0.018;
        const fx = (dx / dist) * pull;
        const fy = (dy / dist) * pull;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      for (const node of nodes) {
        if (dragRef.current.mode === 'node' && dragRef.current.nodeId === node.id) {
          node.vx = 0;
          node.vy = 0;
          continue;
        }
        node.vx += -node.x * 0.0022;
        node.vy += -node.y * 0.0022;
        node.vx *= 0.84;
        node.vy *= 0.84;
        node.x += node.vx;
        node.y += node.vy;
      }

      const activeId = hoveredIdRef.current || selectedNode?.id || null;
      const neighbors = new Set<string>();
      if (activeId) {
        neighbors.add(activeId);
        for (const e of edges) {
          if (e.source === activeId) neighbors.add(e.target);
          if (e.target === activeId) neighbors.add(e.source);
        }
      }

      const cam = cameraRef.current;
      const q = queryRef.current;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2 + cam.x, height / 2 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);

      for (const edge of edges) {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        if (!a || !b) continue;
        const isHighlighted =
          activeId && (edge.source === activeId || edge.target === activeId);
        const isDimmed = activeId && !isHighlighted;

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        if (edge.kind === 'link') {
          ctx.strokeStyle = isHighlighted
            ? '#3b82f6'
            : dark
              ? 'rgba(148,163,184,0.42)'
              : 'rgba(100,116,139,0.42)';
          ctx.lineWidth = isHighlighted ? 2.2 : 1.25;
        } else {
          ctx.strokeStyle = isHighlighted
            ? '#94a3b8'
            : dark
              ? 'rgba(100,116,139,0.25)'
              : 'rgba(148,163,184,0.35)';
          ctx.lineWidth = isHighlighted ? 1.5 : 0.9;
        }
        ctx.globalAlpha = isDimmed ? 0.12 : 1;
        ctx.stroke();
      }

      ctx.font = '11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';

      for (const node of nodes) {
        const radius = node.kind === 'folder' ? 7.5 : 6 + Math.min(node.degree, 6) * 0.9;
        const matchesSearch = !q || node.label.toLowerCase().includes(q);
        const isFocused = activeId ? neighbors.has(node.id) : true;
        const alpha = matchesSearch && isFocused ? 1 : 0.18;

        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = NODE_COLORS[node.kind];
        ctx.fill();

        if (node.id === activeId || (q && matchesSearch)) {
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = dark ? '#f8fafc' : '#0f172a';
          ctx.stroke();
        }

        const labelY = node.y + radius + 13;
        ctx.fillStyle = dark ? '#e4e4e7' : '#1e293b';
        const shortLabel =
          node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label;
        ctx.fillText(shortLabel, node.x, labelY);
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [dark, selectedNode]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - rect.width / 2 - cam.x) / cam.zoom,
      y: (clientY - rect.top - rect.height / 2 - cam.y) / cam.zoom,
    };
  };

  const findNodeAt = (wx: number, wy: number): GraphNode | null => {
    for (let i = nodesRef.current.length - 1; i >= 0; i -= 1) {
      const node = nodesRef.current[i];
      const hitRadius = node.kind === 'folder' ? 12 : 13;
      const dx = wx - node.x;
      const dy = wy - node.y;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) return node;
    }
    return null;
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const pos = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(pos.x, pos.y);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (hit) {
      dragRef.current = {
        mode: 'node',
        nodeId: hit.id,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
    } else {
      dragRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag.mode === 'node' && drag.nodeId) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      const pos = screenToWorld(e.clientX, e.clientY);
      const node = nodesRef.current.find((n) => n.id === drag.nodeId);
      if (node) {
        node.x = pos.x;
        node.y = pos.y;
      }
      return;
    }

    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      cameraRef.current.x += dx;
      cameraRef.current.y += dy;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      return;
    }

    const pos = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(pos.x, pos.y);
    hoveredIdRef.current = hit?.id || null;
    e.currentTarget.style.cursor = hit ? 'pointer' : 'grab';
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.moved) {
      const pos = screenToWorld(e.clientX, e.clientY);
      const hit = findNodeAt(pos.x, pos.y);
      setSelectedNode(hit);
    }
    dragRef.current = { mode: 'none', startX: 0, startY: 0, moved: false };
  };

  const handleWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    adjustZoom(e.deltaY < 0 ? 1.1 : 0.9);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--bg)]">
      {/* Top graph toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Highlight node..."
              className="h-7 w-44 rounded-md border border-[var(--border)] bg-[var(--bg)] pr-2 pl-8 text-xs"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowFilterBar((v) => !v)}
            className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs ${
              showFilterBar || hasCustomFilters
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]'
            }`}
          >
            <Filter className="h-3 w-3" />
            Filter
          </button>

          {hasCustomFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="cursor-pointer text-[11px] text-[var(--danger)] hover:underline"
            >
              Reset Filter
            </button>
          ) : null}

          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
            {stats.nodeCount} nodes · {stats.edgeCount} links
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => adjustZoom(1.2)}
            title="Zoom in"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--surface-muted)]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(0.82)}
            title="Zoom out"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--surface-muted)]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetLayout}
            title="Reset layout"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--surface-muted)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-1 inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[var(--border)] px-2.5 text-xs hover:bg-[var(--surface-muted)]"
          >
            <Maximize2 className="h-3 w-3" /> Kembali ke Editor
          </button>
        </div>
      </div>

      {/* Expandable filter bar */}
      {showFilterBar ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border)] bg-[var(--surface-muted)]/60 px-4 py-2 text-[11px]">
          <label className="flex items-center gap-1.5">
            <span className="text-[var(--text-muted)]">Cabang:</span>
            <select
              value={folderScope}
              onChange={(e) => setFolderScope(e.target.value)}
              className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px]"
            >
              <option value="all">Semua Folder</option>
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.path}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[var(--text-muted)]">Ekstensi:</span>
            <select
              value={extFilter}
              onChange={(e) => setExtFilter(e.target.value)}
              className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px]"
            >
              <option value="all">Semua</option>
              <option value=".md">.md</option>
              <option value=".json">.json</option>
              <option value=".yaml">.yaml</option>
              <option value=".yml">.yml</option>
              <option value=".txt">.txt</option>
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-3 text-[var(--text-muted)]">
            <label className="inline-flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={includeLinkEdges}
                onChange={(e) => setIncludeLinkEdges(e.target.checked)}
              />
              Link [[wikilink]]/ref
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={includeFolderEdges}
                onChange={(e) => setIncludeFolderEdges(e.target.checked)}
              />
              Garis folder
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={connectedOnly}
                onChange={(e) => setConnectedOnly(e.target.checked)}
              />
              Hanya terhubung
            </label>
          </div>
        </div>
      ) : null}

      {/* Canvas area */}
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
            Membangun graph koneksi...
          </div>
        ) : error ? (
          <div className="flex h-full items-center justify-center text-xs text-[var(--danger)]">
            {error}
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            className="block h-full w-full touch-none"
          />
        )}

        {/* Clickable legend = node type filter */}
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]/95 p-1.5 text-[11px] shadow-sm backdrop-blur">
          {ALL_KINDS.map((kind) => {
            const active = visibleKinds.has(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => toggleKind(kind)}
                title={active ? `Sembunyikan ${kind}` : `Tampilkan ${kind}`}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 capitalize transition ${
                  active
                    ? 'bg-[var(--surface-muted)] text-[var(--text)]'
                    : 'opacity-40 hover:opacity-75'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: NODE_COLORS[kind] }}
                />
                {kind}
              </button>
            );
          })}
        </div>

        {/* Selected node card */}
        {selectedNode ? (
          <div className="absolute top-3 right-3 w-64 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-lg">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{selectedNode.label}</p>
                <p className="mt-0.5 text-[10px] text-[var(--text-muted)] capitalize">
                  {selectedNode.kind} · {selectedNode.degree} koneksi
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="cursor-pointer rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {selectedNode.kind === 'folder' && selectedNode.category ? (
              <button
                type="button"
                onClick={() => {
                  onSelectFolder(selectedNode.category!);
                  onClose();
                }}
                className="mt-2 h-8 w-full cursor-pointer rounded-lg bg-[var(--accent)] text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Buka Folder
              </button>
            ) : selectedNode.category && selectedNode.fileName ? (
              <button
                type="button"
                onClick={() => {
                  onOpenFile(selectedNode.category!, selectedNode.fileName!);
                  onClose();
                }}
                className="mt-2 h-8 w-full cursor-pointer rounded-lg bg-[var(--accent)] text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Buka &amp; Edit File
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
