import * as React from "react";
import {
  ExternalLink,
  List,
  Network,
  RotateCcw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WikiGraphEdge, WikiGraphNode } from "@/types/wiki";

type NodeTypeFilter = "ALL" | WikiGraphNode["type"];

const NODE_META: Record<
  WikiGraphNode["type"],
  { label: string; fill: string; stroke: string; text: string; badgeClass: string }
> = {
  WIKI_PAGE: {
    label: "Wiki page",
    fill: "#EFF6FF",
    stroke: "#2563EB",
    text: "#1E3A8A",
    badgeClass: "border-primary-200 bg-primary-50 text-primary-700",
  },
  CARD: {
    label: "Card",
    fill: "#ECFDF5",
    stroke: "#059669",
    text: "#065F46",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  GITHUB_PR: {
    label: "Pull request",
    fill: "#EEF2FF",
    stroke: "#4F46E5",
    text: "#312E81",
    badgeClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
  },
  DOCUMENT: {
    label: "Document",
    fill: "#FFFBEB",
    stroke: "#D97706",
    text: "#78350F",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
};

const FILTER_OPTIONS: Array<{ value: NodeTypeFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "WIKI_PAGE", label: "Wiki pages" },
  { value: "CARD", label: "Cards" },
  { value: "GITHUB_PR", label: "Pull requests" },
  { value: "DOCUMENT", label: "Documents" },
];

const CANVAS_W = 860;
const CANVAS_H = 520;

function parseSafeUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function layoutNodes(nodes: WikiGraphNode[]): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  if (nodes.length === 0) return positions;

  const groups: WikiGraphNode["type"][] = ["WIKI_PAGE", "CARD", "GITHUB_PR", "DOCUMENT"];
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;

  const grouped = new Map<WikiGraphNode["type"], WikiGraphNode[]>();
  for (const type of groups) {
    grouped.set(
      type,
      nodes.filter((node) => node.type === type)
    );
  }

  const wikiNodes = grouped.get("WIKI_PAGE") ?? [];
  wikiNodes.forEach((node, idx) => {
    const angle = (2 * Math.PI * idx) / Math.max(1, wikiNodes.length) - Math.PI / 2;
    const rx = wikiNodes.length === 1 ? 0 : Math.min(250, Math.max(155, wikiNodes.length * 36));
    const ry = wikiNodes.length === 1 ? 0 : Math.min(165, Math.max(125, wikiNodes.length * 28));
    positions.set(node.id, {
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  });

  const outerNodes = [
    ...(grouped.get("CARD") ?? []),
    ...(grouped.get("GITHUB_PR") ?? []),
    ...(grouped.get("DOCUMENT") ?? []),
  ];
  outerNodes.forEach((node, idx) => {
    const angle = (2 * Math.PI * idx) / Math.max(1, outerNodes.length) - Math.PI / 4;
    const rx = Math.min(355, 250 + outerNodes.length * 6);
    const ry = Math.min(220, 185 + outerNodes.length * 3);
    positions.set(node.id, {
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  });

  return positions;
}

export interface WikiGraphViewProps {
  nodes: WikiGraphNode[];
  edges: WikiGraphEdge[];
  onOpenWikiPage: (pageId: string) => void;
  onOpenBoardCard: (boardId: string, cardId: string) => void;
  onOpenDocuments: () => void;
}

export const WikiGraphView: React.FC<WikiGraphViewProps> = ({
  nodes,
  edges,
  onOpenWikiPage,
  onOpenBoardCard,
  onOpenDocuments,
}) => {
  const [typeFilter, setTypeFilter] = React.useState<NodeTypeFilter>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [needsReviewOnly, setNeedsReviewOnly] = React.useState(false);
  const [displayMode, setDisplayMode] = React.useState<"graph" | "list">("graph");
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  const dragRef = React.useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredNodes = React.useMemo(() => {
    return nodes.filter((node) => {
      if (typeFilter !== "ALL" && node.type !== typeFilter) return false;
      if (needsReviewOnly && !node.isPotentiallyStale) return false;
      if (normalizedQuery && !node.label.toLowerCase().includes(normalizedQuery)) return false;
      return true;
    });
  }, [nodes, typeFilter, needsReviewOnly, normalizedQuery]);

  const filteredNodeIds = React.useMemo(
    () => new Set(filteredNodes.map((n) => n.id)),
    [filteredNodes]
  );

  const filteredEdges = React.useMemo(
    () =>
      edges.filter((edge) => filteredNodeIds.has(edge.source) && filteredNodeIds.has(edge.target)),
    [edges, filteredNodeIds]
  );

  const positions = React.useMemo(() => layoutNodes(filteredNodes), [filteredNodes]);

  const selectedNode = filteredNodes.find((n) => n.id === selectedNodeId) ?? null;
  const focusId = hoveredNodeId ?? selectedNode?.id ?? null;

  const connectedNeighbors = React.useMemo(() => {
    if (!selectedNode) return [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const neighborIds = new Set<string>();
    for (const edge of edges) {
      if (edge.source === selectedNode.id) neighborIds.add(edge.target);
      if (edge.target === selectedNode.id) neighborIds.add(edge.source);
    }
    return Array.from(neighborIds)
      .map((id) => byId.get(id))
      .filter((n): n is WikiGraphNode => Boolean(n));
  }, [selectedNode, nodes, edges]);

  const countFor = (filter: NodeTypeFilter) =>
    filter === "ALL" ? nodes.length : nodes.filter((n) => n.type === filter).length;

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleJump = (node: WikiGraphNode) => {
    if (node.type === "WIKI_PAGE") {
      onOpenWikiPage(node.id.replace(/^page:/, ""));
    } else if (node.type === "CARD" && node.boardId) {
      onOpenBoardCard(node.boardId, node.id.replace(/^card:/, ""));
    } else if (node.type === "DOCUMENT") {
      onOpenDocuments();
    }
  };

  return (
    <section
      aria-label="Interactive knowledge graph"
      className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Network className="h-5 w-5 text-primary-600" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-neutral-900">Knowledge Graph</h2>
            <p className="text-xs text-neutral-500">
              <span className="tabular-nums">{filteredNodes.length}</span> nodes ·{" "}
              <span className="tabular-nums">{filteredEdges.length}</span> links
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search nodes..."
              aria-label="Search graph nodes"
              className="h-8 w-44 rounded-lg border border-neutral-200 bg-neutral-50 pl-8 pr-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:outline-none"
            />
          </div>

          {displayMode === "graph" && (
          <div className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
              className="rounded p-1 text-neutral-600 hover:bg-white hover:text-neutral-900"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-10 text-center text-[11px] font-medium tabular-nums text-neutral-600">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.2).toFixed(2))))}
              className="rounded p-1 text-neutral-600 hover:bg-white hover:text-neutral-900"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset view"
              onClick={handleResetView}
              className="rounded p-1 text-neutral-600 hover:bg-white hover:text-neutral-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
          )}
        </div>
      </div>

      {/* Filter Chips + Needs review + Graph/List toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = typeFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(opt.value)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "border-primary-500 bg-primary-50 text-primary-700"
                    : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                }`}
              >
                <span>{opt.label}</span>
                <span className="text-[10px] tabular-nums opacity-75">{countFor(opt.value)}</span>
              </button>
            );
          })}

          <button
            type="button"
            aria-pressed={needsReviewOnly}
            onClick={() => setNeedsReviewOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
              needsReviewOnly
                ? "border-amber-400 bg-amber-50 text-amber-800"
                : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
            }`}
          >
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Needs review only
          </button>
        </div>

        <div
          role="group"
          aria-label="Graph view mode"
          className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-100/80 p-0.5"
        >
          <button
            type="button"
            aria-pressed={displayMode === "graph"}
            onClick={() => setDisplayMode("graph")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition ${
              displayMode === "graph"
                ? "bg-white font-medium text-neutral-900 shadow-2xs"
                : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            Graph
          </button>
          <button
            type="button"
            aria-pressed={displayMode === "list"}
            onClick={() => setDisplayMode("list")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition ${
              displayMode === "list"
                ? "bg-white font-medium text-neutral-900 shadow-2xs"
                : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            List
          </button>
        </div>
      </div>

      {/* Canvas or Accessible List View + Side Preview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {displayMode === "list" ? (
          <div
            className={`rounded-xl border border-neutral-200 bg-white ${
              selectedNode ? "lg:col-span-8" : "lg:col-span-12"
            }`}
          >
            {filteredNodes.length === 0 ? (
              <div className="flex h-60 items-center justify-center text-xs text-neutral-400">
                No graph nodes match your current filter.
              </div>
            ) : (
              <ul className="divide-y divide-neutral-100">
                {(() => {
                  const degreeMap = new Map<string, number>();
                  for (const e of edges) {
                    degreeMap.set(e.source, (degreeMap.get(e.source) ?? 0) + 1);
                    degreeMap.set(e.target, (degreeMap.get(e.target) ?? 0) + 1);
                  }
                  return filteredNodes.map((node) => {
                  const meta = NODE_META[node.type];
                  const degree = degreeMap.get(node.id) ?? 0;
                  const isSelected = node.id === selectedNodeId;
                  return (
                    <li key={node.id}>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedNodeId(node.id)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs transition-colors ${
                          isSelected ? "bg-blue-50/60" : "hover:bg-neutral-50"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {node.isPotentiallyStale && (
                            <span
                              aria-label="Needs review"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                            />
                          )}
                          <span className="truncate font-medium text-neutral-900">
                            {node.label}
                          </span>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <span className="shrink-0 tabular-nums text-neutral-400">
                          {degree} {degree === 1 ? "link" : "links"}
                        </span>
                      </button>
                    </li>
                  );
                });
                })()}
              </ul>
            )}
          </div>
        ) : (
        <div
          className={`relative overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50/60 ${
            selectedNode ? "lg:col-span-8" : "lg:col-span-12"
          }`}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("[data-graph-node='true']")) return;
            dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current) return;
            setPan({
              x: dragRef.current.panX + (e.clientX - dragRef.current.x),
              y: dragRef.current.panY + (e.clientY - dragRef.current.y),
            });
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerLeave={() => {
            dragRef.current = null;
          }}
        >
          {filteredNodes.length === 0 ? (
            <div className="flex h-80 items-center justify-center text-xs text-neutral-400">
              No graph nodes match your current filter.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              className="h-[420px] w-full cursor-grab select-none active:cursor-grabbing"
              data-testid="wiki-graph-svg"
            >
              <g
                data-testid="wiki-graph-transform"
                transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
              >
                {/* Edges */}
                {filteredEdges.map((edge) => {
                  const s = positions.get(edge.source);
                  const t = positions.get(edge.target);
                  if (!s || !t) return null;
                  const highlighted =
                    focusId !== null && (edge.source === focusId || edge.target === focusId);
                  return (
                    <line
                      key={edge.id}
                      x1={s.x}
                      y1={s.y}
                      x2={t.x}
                      y2={t.y}
                      stroke={highlighted ? "#2563EB" : "#CBD5E1"}
                      strokeWidth={highlighted ? 2.2 : 1.25}
                      strokeOpacity={focusId && !highlighted ? 0.25 : 0.9}
                    />
                  );
                })}

                {/* Nodes */}
                {filteredNodes.map((node) => {
                  const pos = positions.get(node.id);
                  if (!pos) return null;
                  const meta = NODE_META[node.type];
                  const isSelected = node.id === selectedNodeId;
                  const labelText =
                    node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label;
                  return (
                    <g
                      key={node.id}
                      data-graph-node="true"
                      transform={`translate(${pos.x}, ${pos.y})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${meta.label}: ${node.label}`}
                      onClick={() => setSelectedNodeId(node.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedNodeId(node.id);
                        }
                      }}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      className="cursor-pointer focus:outline-none [&:focus-visible_rect]:stroke-[#2563EB] [&:focus-visible_rect]:stroke-[2.5]"
                    >
                      <rect
                        x={-72}
                        y={-18}
                        width={144}
                        height={36}
                        rx={10}
                        fill={meta.fill}
                        stroke={meta.stroke}
                        strokeWidth={isSelected ? 2.5 : 1.4}
                      />
                      {node.isPotentiallyStale && (
                        <circle
                          cx={62}
                          cy={-12}
                          r={5}
                          fill="#F59E0B"
                          stroke="#FFFFFF"
                          strokeWidth={1.5}
                          aria-label="Needs review"
                        />
                      )}
                      <text
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={meta.text}
                        fontSize={11}
                        fontWeight={600}
                      >
                        {labelText}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
        </div>
        )}

        {/* Side Preview Panel */}
        {selectedNode && (
          <aside
            aria-label="Selected graph node details"
            className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 lg:col-span-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${NODE_META[selectedNode.type].badgeClass}`}
              >
                {NODE_META[selectedNode.type].label}
              </span>
              <button
                type="button"
                aria-label="Close node preview"
                onClick={() => setSelectedNodeId(null)}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="text-sm font-bold text-neutral-900">{selectedNode.label}</h3>
              {selectedNode.slug && (
                <p className="font-mono text-[11px] text-neutral-400">{selectedNode.slug}</p>
              )}
            </div>

            {selectedNode.type === "GITHUB_PR" ? (
              (() => {
                const safeUrl = parseSafeUrl(selectedNode.url);
                return safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-primary-600 text-xs font-semibold text-white hover:bg-primary-700"
                  >
                    Open pull request
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <p className="text-xs text-neutral-400">External URL unavailable.</p>
                );
              })()
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={selectedNode.type === "CARD" && !selectedNode.boardId}
                onClick={() => handleJump(selectedNode)}
                className="h-8 w-full rounded-lg bg-primary-600 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {selectedNode.type === "WIKI_PAGE"
                  ? "Open wiki page"
                  : selectedNode.type === "CARD"
                    ? "Open board card"
                    : "View uploaded files"}
              </Button>
            )}

            {connectedNeighbors.length > 0 && (
              <div className="space-y-2 border-t border-neutral-100 pt-3">
                <div className="text-[11px] font-semibold text-neutral-500">
                  Connected ({connectedNeighbors.length})
                </div>
                <div className="space-y-1">
                  {connectedNeighbors.map((neighbor) => (
                    <button
                      key={neighbor.id}
                      type="button"
                      onClick={() => setSelectedNodeId(neighbor.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-neutral-700 hover:bg-neutral-50"
                    >
                      <span className="truncate font-medium">{neighbor.label}</span>
                      <span className="shrink-0 text-[10px] text-neutral-400">
                        {NODE_META[neighbor.type].label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </section>
  );
};
