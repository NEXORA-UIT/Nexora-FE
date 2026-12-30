const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
export const ALLOWED_IMAGE_PROTOCOLS = new Set(["http:", "https:"]);

function stripControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += input[i];
    }
  }
  return out;
}

export function parseSafeUrl(raw: string | undefined, allowedProtocols: Set<string>): string | null {
  if (!raw) return null;
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned) return null;
  try {
    const base =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://nexora.local";
    const parsed = new URL(cleaned, base);
    if (!allowedProtocols.has(parsed.protocol)) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function isSafeHref(href: string | undefined): boolean {
  return parseSafeUrl(href, ALLOWED_PROTOCOLS) !== null;
}

export { ALLOWED_PROTOCOLS };

export type MarkdownFormatAction =
  | "bold"
  | "italic"
  | "code"
  | "heading"
  | "list"
  | "checklist"
  | "link";

export interface FormatResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
}

function prefixSelectedLines(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
  fallback: string
): FormatResult {
  const lineStart = value.lastIndexOf("\n", Math.max(0, selectionStart - 1)) + 1;
  const rawEnd = value.indexOf("\n", selectionEnd);
  const lineEnd = rawEnd === -1 ? value.length : rawEnd;
  const segment = value.slice(lineStart, lineEnd);

  if (!segment) {
    const inserted = `${prefix}${fallback}`;
    return {
      nextValue: value.slice(0, lineStart) + inserted + value.slice(lineEnd),
      selectionStart: lineStart + prefix.length,
      selectionEnd: lineStart + inserted.length,
    };
  }

  const transformed = segment
    .split("\n")
    .map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`))
    .join("\n");

  return {
    nextValue: value.slice(0, lineStart) + transformed + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + transformed.length,
  };
}

function wrapSelection(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  before: string,
  after: string,
  placeholder: string
): FormatResult {
  const selected = value.slice(selectionStart, selectionEnd);
  const inner = selected || placeholder;
  const inserted = `${before}${inner}${after}`;
  return {
    nextValue: value.slice(0, selectionStart) + inserted + value.slice(selectionEnd),
    selectionStart: selectionStart + before.length,
    selectionEnd: selectionStart + before.length + inner.length,
  };
}

export function applyMarkdownFormat(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: MarkdownFormatAction
): FormatResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));

  switch (action) {
    case "bold":
      return wrapSelection(value, start, end, "**", "**", "bold text");
    case "italic":
      return wrapSelection(value, start, end, "*", "*", "italic text");
    case "code": {
      const selected = value.slice(start, end);
      if (selected.includes("\n")) {
        return wrapSelection(value, start, end, "```\n", "\n```", "code");
      }
      return wrapSelection(value, start, end, "`", "`", "code");
    }
    case "heading":
      return prefixSelectedLines(value, start, end, "## ", "Heading");
    case "list":
      return prefixSelectedLines(value, start, end, "- ", "List item");
    case "checklist":
      return prefixSelectedLines(value, start, end, "- [ ] ", "Task item");
    case "link": {
      const selected = value.slice(start, end) || "link text";
      const prefix = `[${selected}](`;
      const url = "https://";
      const inserted = `${prefix}${url})`;
      return {
        nextValue: value.slice(0, start) + inserted + value.slice(end),
        selectionStart: start + prefix.length,
        selectionEnd: start + prefix.length + url.length,
      };
    }
  }
}
