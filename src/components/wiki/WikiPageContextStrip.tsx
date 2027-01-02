import * as React from "react";
import { FileText, Hash, Link2 } from "lucide-react";

export interface WikiContextStripProps {
  markdown: string;
  backlinks?: Array<{ id: string; sourcePageId: string; title: string }>;
  relatedFiles?: Array<{ id: string; fileName: string }>;
  onOpenLinkedPage?: (pageId: string) => void;
  onOpenCardKey?: (cardKey: string) => void;
  onOpenFile?: (fileId: string) => void;
}

function extractCardKeys(markdown: string): string[] {
  const keys = new Set<string>();
  let inFence = false;
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const withoutInlineCode = rawLine.replace(/`[^`\n]+`/g, " ");
    const matches = withoutInlineCode.matchAll(/(?:^|\s)#([A-Z][A-Z0-9]*-\d+)\b/g);
    for (const m of matches) {
      if (m[1]) keys.add(m[1]);
    }
  }
  return Array.from(keys);
}

export const WikiPageContextStrip: React.FC<WikiContextStripProps> = ({
  markdown,
  backlinks = [],
  relatedFiles = [],
  onOpenLinkedPage,
  onOpenCardKey,
  onOpenFile,
}) => {
  const cardKeys = React.useMemo(() => extractCardKeys(markdown), [markdown]);

  if (cardKeys.length === 0 && backlinks.length === 0 && relatedFiles.length === 0) {
    return null;
  }

  return (
    <footer
      aria-label="Page context"
      className="mt-10 space-y-4 border-t border-slate-200/80 pt-6"
    >
      {cardKeys.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Hash className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Linked cards ({cardKeys.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {cardKeys.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onOpenCardKey?.(key)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-white"
              >
                #{key}
              </button>
            ))}
          </div>
        </div>
      )}

      {backlinks.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Backlinks ({backlinks.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {backlinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => onOpenLinkedPage?.(link.sourcePageId)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-white hover:text-[#2563EB]"
              >
                {link.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {relatedFiles.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Files ({relatedFiles.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {relatedFiles.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={() => onOpenFile?.(file.id)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-white"
              >
                {file.fileName}
              </button>
            ))}
          </div>
        </div>
      )}
    </footer>
  );
};
