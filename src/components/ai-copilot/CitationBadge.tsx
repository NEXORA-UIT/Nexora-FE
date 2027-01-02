import * as React from "react";
import { AlertTriangle } from "lucide-react";

export interface CitationBadgeProps {
  label: string;
  title: string;
  snippet?: string;
  pageNumber?: number | null;
  headingAnchor?: string | null;
  versionMismatch?: boolean;
  onSelect?: () => void;
}

export const CitationBadge: React.FC<CitationBadgeProps> = ({
  label,
  title,
  snippet,
  pageNumber,
  headingAnchor,
  versionMismatch = false,
  onSelect,
}) => {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLSpanElement>(null);
  const tooltipId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <span
      ref={rootRef}
      className="relative mx-0.5 inline-block align-baseline"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`${label} ${title}`}
        aria-describedby={open ? tooltipId : undefined}
        className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
      >
        {label}
      </button>

      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className="absolute bottom-full left-1/2 z-40 mb-1.5 w-64 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-3 text-left shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 text-xs font-medium text-slate-900">{title}</p>
            {(pageNumber || headingAnchor) && (
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                {pageNumber ? `p.${pageNumber}` : `#${headingAnchor}`}
              </span>
            )}
          </div>
          {snippet && (
            <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-slate-600">
              {snippet}
            </p>
          )}
          {versionMismatch && (
            <div className="mt-2 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Trang đã cập nhật phiên bản mới hơn</span>
            </div>
          )}
        </div>
      )}
    </span>
  );
};
