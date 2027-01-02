import { GITHUB_WEBHOOK_URL } from "@/apis/github.api";

export const OAUTH_STATE_KEY_GOOGLE = "nexora_oauth_state_google";
export const OAUTH_STATE_KEY_GITHUB_LOGIN = "nexora_oauth_state_github_login";
export const OAUTH_STATE_KEY_GITHUB_CONNECT = "nexora_oauth_state_github_connect";
export const OAUTH_RETURN_TO_GITHUB_CONNECT = "nexora_oauth_return_to_github_connect";

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function getSafeInternalReturnTo(value?: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\") || hasControlChars(value)) return null;
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    if (!url.pathname.startsWith("/") || url.pathname.startsWith("//")) return null;
    if (url.pathname.includes("\\") || hasControlChars(url.pathname)) return null;
    const normalized = `${url.pathname}${url.search}${url.hash}`;
    if (new URL(normalized, window.location.origin).origin !== window.location.origin) {
      return null;
    }
    return normalized;
  } catch {
    return null;
  }
}

export function saveGitHubConnectState(loginToken: string, returnTo?: string): void {
  sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_CONNECT, loginToken);
  const safeReturnTo = getSafeInternalReturnTo(returnTo);
  if (safeReturnTo) {
    sessionStorage.setItem(OAUTH_RETURN_TO_GITHUB_CONNECT, safeReturnTo);
  } else {
    sessionStorage.removeItem(OAUTH_RETURN_TO_GITHUB_CONNECT);
  }
}

export function clearGitHubConnectState(): void {
  sessionStorage.removeItem(OAUTH_STATE_KEY_GITHUB_CONNECT);
  sessionStorage.removeItem(OAUTH_RETURN_TO_GITHUB_CONNECT);
}

export function clearGitHubLoginState(): void {
  sessionStorage.removeItem(OAUTH_STATE_KEY_GITHUB_LOGIN);
}

export interface GitHubCallbackFlowResolution {
  flow: "login" | "connect" | null;
  storageKey: string | null;
  returnTo: string | null;
}

export function resolveGitHubCallbackFlow(state: string | null): GitHubCallbackFlowResolution {
  const savedConnect = sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_CONNECT);
  const savedLogin = sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_LOGIN);
  const savedReturnTo = getSafeInternalReturnTo(
    sessionStorage.getItem(OAUTH_RETURN_TO_GITHUB_CONNECT)
  );

  if (state) {
    if (savedConnect && savedConnect === state) {
      return {
        flow: "connect",
        storageKey: OAUTH_STATE_KEY_GITHUB_CONNECT,
        returnTo: savedReturnTo,
      };
    }
    if (savedLogin && savedLogin === state) {
      return {
        flow: "login",
        storageKey: OAUTH_STATE_KEY_GITHUB_LOGIN,
        returnTo: null,
      };
    }
    return { flow: null, storageKey: null, returnTo: null };
  }

  if (savedConnect) {
    return {
      flow: "connect",
      storageKey: OAUTH_STATE_KEY_GITHUB_CONNECT,
      returnTo: savedReturnTo,
    };
  }

  return { flow: null, storageKey: null, returnTo: null };
}

function tryParseHttpUrl(raw?: string | null): URL | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getFullWebhookUrl(serverUrl?: string | null): {
  url: string;
  isLocal: boolean;
} {
  const parsed =
    tryParseHttpUrl(serverUrl) ??
    tryParseHttpUrl(GITHUB_WEBHOOK_URL) ??
    new URL("/api/v1/github/webhooks", window.location.origin);
  return {
    url: parsed.toString(),
    isLocal: LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase()),
  };
}
