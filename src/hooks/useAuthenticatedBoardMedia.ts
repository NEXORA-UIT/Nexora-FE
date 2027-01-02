import * as React from "react";
import { boardApi } from "@/apis/board.api";
import { isApiBoardMediaUrl, isExternalHttpUrl } from "@/utils/board-media";

export interface AuthenticatedBoardMediaState {
  resolvedUrl: string | null;
  isLoading: boolean;
  hasError: boolean;
}

/**
 * Resolves a board cover or background URL safely:
 * - Backend `/api/v1/boards/...` URLs are fetched via `apiClient` (Bearer auth)
 *   as a Blob, converted to an object URL, and revoked on change/unmount.
 * - External `http(s)://`, `blob:`, and `data:` URLs are returned directly.
 * - Any fetch error falls back to `{ resolvedUrl: null, hasError: true }`.
 */
export function useAuthenticatedBoardMedia(
  url?: string | null
): AuthenticatedBoardMediaState {
  const [state, setState] = React.useState<AuthenticatedBoardMediaState>(() => {
    if (!url) return { resolvedUrl: null, isLoading: false, hasError: false };
    if (isExternalHttpUrl(url) || url.startsWith("blob:") || url.startsWith("data:")) {
      return { resolvedUrl: url, isLoading: false, hasError: false };
    }
    return { resolvedUrl: null, isLoading: true, hasError: false };
  });

  React.useEffect(() => {
    if (!url) {
      setState({ resolvedUrl: null, isLoading: false, hasError: false });
      return;
    }

    if (isExternalHttpUrl(url) || url.startsWith("blob:") || url.startsWith("data:")) {
      setState({ resolvedUrl: url, isLoading: false, hasError: false });
      return;
    }

    if (!isApiBoardMediaUrl(url)) {
      setState({ resolvedUrl: null, isLoading: false, hasError: true });
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    setState({ resolvedUrl: null, isLoading: true, hasError: false });

    boardApi
      .fetchBoardMediaBlob(url)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ resolvedUrl: objectUrl, isLoading: false, hasError: false });
      })
      .catch(() => {
        if (cancelled) return;
        setState({ resolvedUrl: null, isLoading: false, hasError: true });
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [url]);

  return state;
}
