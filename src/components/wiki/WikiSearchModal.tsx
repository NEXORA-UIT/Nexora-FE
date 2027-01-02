import * as React from "react";
import { FileText, Hash, Search, Sparkles, BookOpen, X } from "lucide-react";
import { wikiApi } from "@/apis/wiki.api";
import type { WikiPageSummary } from "@/types/wiki";

export type SearchResultItem = {
  id: string;
  type: "page" | "file" | "card";
  title: string;
  boardId?: string | null;
  boardName?: string | null;
  slug?: string;
  snippet?: string;
  matchedHeading?: string | null;
  cardKey?: string | null;
};

export interface WikiSearchModalProps {
  isOpen: boolean;
  workspaceId: string;
  localPages: WikiPageSummary[];
  initialQuery?: string;
  onClose: () => void;
  onSelectPage: (pageId: string, headingAnchor?: string | null) => void;
  onSelectFile: (fileId: string, boardId?: string | null) => void;
  onSelectCard: (boardId: string, cardId: string) => void;
  onAskAi: (query: string) => void;
}

type TypeFilter = "all" | "page" | "file" | "card";

const TYPE_PILLS: Array<{ id: TypeFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "page", label: "Pages" },
  { id: "file", label: "Files" },
  { id: "card", label: "Cards" },
];

export const WikiSearchModal: React.FC<WikiSearchModalProps> = ({
  isOpen,
  workspaceId,
  localPages,
  initialQuery = "",
  onClose,
  onSelectPage,
  onSelectFile,
  onSelectCard,
  onAskAi,
}) => {
  const [query, setQuery] = React.useState(initialQuery);
  const [typeFilter, setTypeFilter] = React.useState<TypeFilter>("all");
  const [results, setResults] = React.useState<SearchResultItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const requestSeqRef = React.useRef(0);

  React.useEffect(() => {
    if (!isOpen) return;
    setQuery(initialQuery);
    setActiveIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [isOpen, initialQuery]);

  React.useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    const seq = ++requestSeqRef.current;
    setSearchError(null);
    if (!trimmed) {
      setIsLoading(false);
      setResults(
        localPages.slice(0, 8).map((p) => ({
          id: p.id,
          type: "page",
          title: p.title,
          slug: p.slug,
          boardId: p.boardId,
        }))
      );
      setActiveIndex(0);
      return;
    }

    const fallbackLocal = (): SearchResultItem[] => {
      const q = trimmed.toLowerCase();
      if (typeFilter === "file" || typeFilter === "card") return [];
      return localPages
        .filter((p) => p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q))
        .slice(0, 12)
        .map((p) => ({
          id: p.id,
          type: "page",
          title: p.title,
          slug: p.slug,
          boardId: p.boardId,
        }));
    };

    const timer = window.setTimeout(() => {
      if (!workspaceId) {
        setResults(fallbackLocal());
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      void wikiApi
        .searchWorkspace(workspaceId, {
          q: trimmed,
          ...(typeFilter !== "all" ? { types: typeFilter } : {}),
          limit: 15,
        })
        .then((res) => {
          if (seq !== requestSeqRef.current) return;
          setResults(res.items ?? []);
          setActiveIndex(0);
        })
        .catch(() => {
          if (seq !== requestSeqRef.current) return;
          setSearchError("Could not reach search service. Showing local matches.");
          setResults(fallbackLocal());
          setActiveIndex(0);
        })
        .finally(() => {
          if (seq === requestSeqRef.current) setIsLoading(false);
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, query, typeFilter, workspaceId, localPages]);

  if (!isOpen) return null;

  const openItem = (item: SearchResultItem) => {
    onClose();
    if (item.type === "page") {
      onSelectPage(item.id, item.matchedHeading);
    } else if (item.type === "file") {
      onSelectFile(item.id, item.boardId);
    } else if (item.type === "card" && item.boardId) {
      onSelectCard(item.boardId, item.id);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown" && results.length > 0) {
      event.preventDefault();
      setActiveIndex((idx) => (idx + 1) % results.length);
    } else if (event.key === "ArrowUp" && results.length > 0) {
      event.preventDefault();
      setActiveIndex((idx) => (idx - 1 + results.length) % results.length);
    } else if (event.key === "Enter" && results[activeIndex]) {
      event.preventDefault();
      openItem(results[activeIndex]);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search wiki"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/35 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search pages, files, or #cards..."
            aria-label="Quick search input"
            className="h-7 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 border-b border-slate-100 px-3.5 py-2">
          {TYPE_PILLS.map((pill) => {
            const active = typeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(pill.id)}
                className={`rounded-md px-2 py-0.5 text-xs transition-colors ${
                  active
                    ? "bg-slate-900 font-medium text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {searchError && (
          <div role="alert" className="border-b border-amber-200 bg-amber-50 px-3.5 py-1.5 text-[11px] text-amber-800">
            {searchError}
          </div>
        )}

        <ul role="listbox" aria-label="Search results" className="max-h-72 overflow-y-auto p-1.5">
          {isLoading ? (
            <li className="px-3 py-6 text-center text-xs text-slate-500">Searching…</li>
          ) : results.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-slate-500">
              No matching pages, files, or cards.
            </li>
          ) : (
            results.map((item, idx) => {
              const Icon =
                item.type === "page" ? BookOpen : item.type === "file" ? FileText : Hash;
              const selected = idx === activeIndex;
              return (
                <li key={`${item.type}-${item.id}`} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => openItem(item)}
                    className={`flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                      selected ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{item.title}</span>
                        {item.cardKey && (
                          <span className="shrink-0 font-mono text-[11px] text-slate-500">
                            #{item.cardKey}
                          </span>
                        )}
                      </div>
                      {item.snippet && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                          {item.snippet}
                        </p>
                      )}
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        {query.trim() && (
          <div className="border-t border-slate-100 bg-slate-50/70 p-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onAskAi(query.trim());
              }}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[#2563EB] hover:bg-blue-50"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Ask AI Copilot about &ldquo;{query.trim()}&rdquo;</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
