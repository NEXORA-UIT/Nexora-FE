import * as React from "react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { slugifyHeading } from "@/components/wiki/wiki-headings";
import type { BoardMember } from "@/types";
import { ALLOWED_IMAGE_PROTOCOLS, ALLOWED_PROTOCOLS, parseSafeUrl } from "@/utils/markdown";
import { createRemarkMentions } from "@/utils/mentions";

const InsidePreContext = React.createContext(false);

const CodeBlockAwareCode: NonNullable<Components["code"]> = ({
  className,
  children,
  ...props
}) => {
  const isInsidePre = React.useContext(InsidePreContext);
  if (isInsidePre || className?.includes("language-")) {
    return (
      <code className={cn("font-mono text-[12px] text-neutral-100", className)} {...props}>
        {children}
      </code>
    );
  }
  return (
    <code
      className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-[0.9em] text-neutral-800"
      {...props}
    >
      {children}
    </code>
  );
};

function extractReactNodeText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractReactNodeText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractReactNodeText(node.props.children);
  }
  return "";
}

function createMarkdownComponents(nextHeadingId: (children: React.ReactNode) => string): Components {
  return {
  h1: ({ children }) => (
    <h1
      id={nextHeadingId(children)}
      className="mb-2 mt-3 scroll-mt-16 text-base font-bold tracking-tight text-neutral-900 first:mt-0"
    >
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2
      id={nextHeadingId(children)}
      className="mb-1.5 mt-3 scroll-mt-16 text-sm font-bold tracking-tight text-neutral-900 first:mt-0"
    >
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3
      id={nextHeadingId(children)}
      className="mb-1 mt-2.5 scroll-mt-16 text-xs font-semibold uppercase tracking-wide text-neutral-700 first:mt-0"
    >
      {children}
    </h3>
  ),
  p: ({ children }) => <p className="mb-2 leading-relaxed last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="mb-2 border-l-2 border-primary-300 bg-neutral-50/80 py-1 pl-3 pr-2 italic text-neutral-600 last:mb-0">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-neutral-200" />,
  code: CodeBlockAwareCode,
  pre: ({ children }) => (
    <InsidePreContext.Provider value={true}>
      <pre className="mb-2 overflow-x-auto rounded-lg border border-neutral-800/10 bg-neutral-900 p-3 font-mono text-[12px] leading-relaxed text-neutral-100 last:mb-0">
        {children}
      </pre>
    </InsidePreContext.Provider>
  ),
  a: ({ href, children }) => {
    if (href && /^#wiki-page:[a-zA-Z0-9_-]+$/.test(href)) {
      return (
        <a href={href} className="font-medium text-primary-700 underline">
          {children}
        </a>
      );
    }
    const safeUrl = parseSafeUrl(href, ALLOWED_PROTOCOLS);
    if (!safeUrl) {
      return <span className="text-neutral-700">{children}</span>;
    }
    return (
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-primary-700 underline decoration-primary-300 underline-offset-2 hover:text-primary-800 hover:decoration-primary-500"
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }) => {
    const safeSrc = parseSafeUrl(src, ALLOWED_IMAGE_PROTOCOLS);
    if (!safeSrc) {
      return alt ? <span className="text-neutral-500">[{alt}]</span> : null;
    }
    return (
      <img
        src={safeSrc}
        alt={alt || ""}
        loading="lazy"
        className="my-2 max-h-80 max-w-full rounded-lg border border-neutral-200 object-contain"
      />
    );
  },
  table: ({ children }) => (
    <div className="mb-2 overflow-x-auto rounded-lg border border-neutral-200 last:mb-0">
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-neutral-50 text-neutral-700">{children}</thead>,
  th: ({ children }) => (
    <th className="border-b border-neutral-200 px-3 py-1.5 font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border-b border-neutral-100 px-3 py-1.5">{children}</td>,
  span: ({ className, children, ...props }) => {
    const rawProps = props as Record<string, unknown>;
    const mentionId = rawProps["data-mention-id"];
    if (typeof mentionId !== "string" || !mentionId) {
      return (
        <span className={className} {...props}>
          {children}
        </span>
      );
    }
    const isSelf = rawProps["data-mention-self"] === "true";
    const isMissing = rawProps["data-mention-missing"] === "true";
    return (
      <span
        data-mention-id={mentionId}
        data-mention-self={isSelf ? "true" : undefined}
        data-mention-missing={isMissing ? "true" : undefined}
        className={cn(
          "inline-flex items-center rounded px-1 py-px text-[0.95em] ring-1 ring-inset",
          isSelf
            ? "bg-amber-50 font-semibold text-amber-800 ring-amber-300/80"
            : isMissing
              ? "bg-neutral-100 font-medium text-neutral-500 ring-neutral-200/80"
              : "bg-primary-50 font-medium text-primary-700 ring-primary-200/80",
          className
        )}
      >
        {children}
      </span>
    );
  },
  input: ({ type, checked }) => {
    if (type === "checkbox") {
      return (
        <input
          type="checkbox"
          checked={Boolean(checked)}
          readOnly
          disabled
          className="mr-1.5 h-3.5 w-3.5 rounded border-neutral-300 align-middle accent-primary-600"
        />
      );
    }
    return null;
  },
  };
}

export interface MentionRenderContext {
  members: readonly BoardMember[];
  currentUserId?: string;
}

export interface SafeMarkdownProps {
  content: string;
  breaks?: boolean;
  mentionContext?: MentionRenderContext;
  className?: string;
}

/**
 * Renders untrusted Markdown safely using react-markdown + remark-gfm
 * (never enables rehype-raw) and strict URL protocol sanitization.
 */
export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({
  content,
  breaks = false,
  mentionContext,
  className,
}) => {
  const plugins = React.useMemo(() => {
    const list = breaks ? [remarkGfm, remarkBreaks] : [remarkGfm];
    if (mentionContext) {
      return [
        ...list,
        createRemarkMentions(mentionContext.members, mentionContext.currentUserId),
      ];
    }
    return list;
  }, [breaks, mentionContext]);

  const markdownComponents = React.useMemo(() => {
    const seen = new Map<string, number>();
    const nextHeadingId = (children: React.ReactNode): string => {
      const text = extractReactNodeText(children)
        .replace(/[`*_[\]()]/g, "")
        .trim();
      const base = slugifyHeading(text);
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      return count === 0 ? base : `${base}-${count}`;
    };
    return createMarkdownComponents(nextHeadingId);
    // Reset per-render heading counter whenever content changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  return (
    <div
      className={cn(
        "min-w-0 break-words text-xs text-neutral-800 sm:text-[13px]",
        className
      )}
    >
      <ReactMarkdown remarkPlugins={plugins} components={markdownComponents}>
        {content}
      </ReactMarkdown>
    </div>
  );
};
