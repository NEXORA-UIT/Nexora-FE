import * as React from "react";
import { extractHeadings } from "./wiki-headings";

export interface WikiTableOfContentsProps {
  markdown: string;
  activeAnchor?: string | null;
  onSelectHeading?: (headingId: string) => void;
}

export const WikiTableOfContents: React.FC<WikiTableOfContentsProps> = ({
  markdown,
  activeAnchor,
  onSelectHeading,
}) => {
  const headings = React.useMemo(() => extractHeadings(markdown), [markdown]);
  const [observedId, setObservedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (headings.length === 0 || typeof IntersectionObserver === "undefined") return;
    const els = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (els.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        if (visible?.target.id) {
          setObservedId(visible.target.id);
        }
      },
      { rootMargin: "-10% 0px -75% 0px", threshold: 0 }
    );

    for (const el of els) observer.observe(el);
    return () => observer.disconnect();
  }, [headings]);

  if (headings.length === 0) return null;

  const currentId = observedId ?? activeAnchor ?? headings[0]?.id ?? null;

  return (
    <nav
      aria-label="On this page"
      className="hidden w-56 shrink-0 self-start xl:sticky xl:top-6 xl:block"
    >
      <p className="mb-2.5 text-xs font-medium text-slate-500">On this page</p>
      <ul className="space-y-1 border-l border-slate-200/80">
        {headings.map((heading) => {
          const isActive = heading.id === currentId;
          const indentClass =
            heading.level === 1 ? "pl-3" : heading.level === 2 ? "pl-4" : "pl-7";
          return (
            <li key={heading.id}>
              <button
                type="button"
                onClick={() => onSelectHeading?.(heading.id)}
                className={`-ml-px block w-full border-l-2 py-1 pr-2 text-left text-xs transition-colors ${indentClass} ${
                  isActive
                    ? "border-[#2563EB] font-medium text-slate-900"
                    : "border-transparent font-normal text-slate-500 hover:border-slate-300 hover:text-slate-800"
                }`}
              >
                <span className="line-clamp-1">{heading.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
