import * as React from "react";
import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";

export interface InlineDocBadgeProps {
  label: string;
  fileName: string;
  pageNumber?: number | null;
  available: boolean;
  onSelect?: () => void;
  className?: string;
}

export const InlineDocBadge: React.FC<InlineDocBadgeProps> = ({
  label,
  fileName,
  pageNumber,
  available,
  onSelect,
  className,
}) => {
  if (!available) {
    return (
      <span
        title="Source document unavailable"
        className={cn(
          "mx-0.5 my-0.5 inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-500",
          className
        )}
      >
        <FileText className="h-3 w-3 shrink-0 text-neutral-400" />
        <span className="font-semibold">{label}</span>
        <span className="max-w-[120px] truncate">{fileName}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      title={pageNumber ? `Open ${fileName} (Page ${pageNumber})` : `Open ${fileName}`}
      aria-label={`${label} ${fileName}${pageNumber ? ` page ${pageNumber}` : ""}`}
      className={cn(
        "mx-0.5 my-0.5 inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20",
        className
      )}
    >
      <FileText className="h-3 w-3 shrink-0 text-emerald-600" />
      <span className="font-semibold">{label}</span>
      <span className="max-w-[130px] truncate">{fileName}</span>
      {pageNumber != null && pageNumber > 0 && (
        <span className="shrink-0 text-[10px] text-emerald-700">p.{pageNumber}</span>
      )}
    </button>
  );
};
