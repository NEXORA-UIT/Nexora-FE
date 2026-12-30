import { ROUTES, getBoardDetailRoute } from "@/constants/routes";

/**
 * Copy text to the clipboard with a safe DOM fallback when the Clipboard API
 * is unavailable (e.g. non-secure contexts or older browsers).
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = typeof document.execCommand === "function" && document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function toAbsoluteUrl(relativePath: string): string {
  if (typeof window === "undefined" || !window.location?.origin) return relativePath;
  return `${window.location.origin}${relativePath}`;
}

export function buildBoardShareUrl(boardId: string): string {
  return toAbsoluteUrl(getBoardDetailRoute(boardId));
}

export function buildCardShareUrl(boardId: string, cardId: string): string {
  return toAbsoluteUrl(getBoardDetailRoute(boardId, cardId));
}

export function buildAssistantShareUrl(boardId: string, conversationId?: string | null): string {
  const params = new URLSearchParams();
  if (boardId) params.set("boardId", boardId);
  if (conversationId) params.set("conversationId", conversationId);
  const query = params.toString();
  return toAbsoluteUrl(query ? `${ROUTES.AI_ASSISTANT}?${query}` : ROUTES.AI_ASSISTANT);
}
