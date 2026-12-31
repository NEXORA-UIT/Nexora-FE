import { beforeEach, describe, expect, it, vi } from "vitest";

const githubApiMock = vi.hoisted(() => ({
  GITHUB_WEBHOOK_URL: "/api/v1/github/webhooks",
}));

vi.mock("@/apis/github.api", () => githubApiMock);

import {
  OAUTH_RETURN_TO_GITHUB_CONNECT,
  OAUTH_STATE_KEY_GITHUB_CONNECT,
  OAUTH_STATE_KEY_GITHUB_LOGIN,
  OAUTH_STATE_KEY_GOOGLE,
  clearGitHubConnectState,
  clearGitHubLoginState,
  getFullWebhookUrl,
  getSafeInternalReturnTo,
  resolveGitHubCallbackFlow,
  saveGitHubConnectState,
} from "../oauth-state";

describe("oauth-state utility", () => {
  beforeEach(() => {
    sessionStorage.clear();
    githubApiMock.GITHUB_WEBHOOK_URL = "/api/v1/github/webhooks";
  });

  it("exposes distinct keys for Google, GitHub login, and GitHub connect flows", () => {
    expect(OAUTH_STATE_KEY_GOOGLE).toBe("nexora_oauth_state_google");
    expect(OAUTH_STATE_KEY_GITHUB_LOGIN).toBe("nexora_oauth_state_github_login");
    expect(OAUTH_STATE_KEY_GITHUB_CONNECT).toBe("nexora_oauth_state_github_connect");
    expect(OAUTH_RETURN_TO_GITHUB_CONNECT).toBe("nexora_oauth_return_to_github_connect");
    expect(OAUTH_STATE_KEY_GITHUB_LOGIN).not.toBe(OAUTH_STATE_KEY_GITHUB_CONNECT);
  });

  describe("getSafeInternalReturnTo", () => {
    it("accepts valid internal paths with query and hash", () => {
      expect(getSafeInternalReturnTo("/boards/abc")).toBe("/boards/abc");
      expect(getSafeInternalReturnTo("/settings?tab=connections")).toBe(
        "/settings?tab=connections"
      );
      expect(getSafeInternalReturnTo("/boards/abc#top")).toBe("/boards/abc#top");
    });

    it("rejects empty, external, protocol-relative, backslash, and control-char vectors", () => {
      expect(getSafeInternalReturnTo(null)).toBeNull();
      expect(getSafeInternalReturnTo(undefined)).toBeNull();
      expect(getSafeInternalReturnTo("")).toBeNull();
      expect(getSafeInternalReturnTo("//evil.com")).toBeNull();
      expect(getSafeInternalReturnTo("https://evil.com/x")).toBeNull();
      expect(getSafeInternalReturnTo("/boards\\evil")).toBeNull();
      expect(getSafeInternalReturnTo("/ok\nbar")).toBeNull();
      expect(getSafeInternalReturnTo("/ok\x00bar")).toBeNull();
      expect(getSafeInternalReturnTo("/ok\x7fbar")).toBeNull();
      expect(getSafeInternalReturnTo("/.//evil.com")).toBeNull();
      expect(getSafeInternalReturnTo("/a/..//evil.com")).toBeNull();
      expect(getSafeInternalReturnTo("/..//evil.com")).toBeNull();
    });
  });

  describe("saveGitHubConnectState & clearing helpers", () => {
    it("saves connect token and safe returnTo without touching login state", () => {
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_LOGIN, "login-tok");

      saveGitHubConnectState("connect-tok", "/boards/b-1");

      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_CONNECT)).toBe("connect-tok");
      expect(sessionStorage.getItem(OAUTH_RETURN_TO_GITHUB_CONNECT)).toBe("/boards/b-1");
      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_LOGIN)).toBe("login-tok");
    });

    it("removes stale returnTo when new returnTo is missing or unsafe", () => {
      sessionStorage.setItem(OAUTH_RETURN_TO_GITHUB_CONNECT, "/boards/old");

      saveGitHubConnectState("connect-tok", "//evil.com");

      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_CONNECT)).toBe("connect-tok");
      expect(sessionStorage.getItem(OAUTH_RETURN_TO_GITHUB_CONNECT)).toBeNull();
    });

    it("clearGitHubConnectState and clearGitHubLoginState only remove their own flow keys", () => {
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_LOGIN, "login-tok");
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_CONNECT, "connect-tok");
      sessionStorage.setItem(OAUTH_RETURN_TO_GITHUB_CONNECT, "/settings?tab=connections");

      clearGitHubConnectState();
      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_CONNECT)).toBeNull();
      expect(sessionStorage.getItem(OAUTH_RETURN_TO_GITHUB_CONNECT)).toBeNull();
      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_LOGIN)).toBe("login-tok");

      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_CONNECT, "connect-tok-2");
      clearGitHubLoginState();
      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_LOGIN)).toBeNull();
      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_CONNECT)).toBe("connect-tok-2");
    });
  });

  describe("resolveGitHubCallbackFlow", () => {
    it("matches connect or login independently when both keys exist", () => {
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_LOGIN, "login-tok");
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_CONNECT, "connect-tok");
      sessionStorage.setItem(OAUTH_RETURN_TO_GITHUB_CONNECT, "/boards/b-1");

      expect(resolveGitHubCallbackFlow("connect-tok")).toEqual({
        flow: "connect",
        storageKey: OAUTH_STATE_KEY_GITHUB_CONNECT,
        returnTo: "/boards/b-1",
      });
      expect(resolveGitHubCallbackFlow("login-tok")).toEqual({
        flow: "login",
        storageKey: OAUTH_STATE_KEY_GITHUB_LOGIN,
        returnTo: null,
      });
    });

    it("falls back to connect when state is absent and connect key is active", () => {
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_CONNECT, "connect-tok");
      sessionStorage.setItem(OAUTH_RETURN_TO_GITHUB_CONNECT, "/settings?tab=connections");

      expect(resolveGitHubCallbackFlow(null)).toEqual({
        flow: "connect",
        storageKey: OAUTH_STATE_KEY_GITHUB_CONNECT,
        returnTo: "/settings?tab=connections",
      });
    });

    it("returns null flow when a non-empty state matches neither key", () => {
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_LOGIN, "login-tok");
      sessionStorage.setItem(OAUTH_STATE_KEY_GITHUB_CONNECT, "connect-tok");

      expect(resolveGitHubCallbackFlow("bogus-state")).toEqual({
        flow: null,
        storageKey: null,
        returnTo: null,
      });
    });
  });

  describe("getFullWebhookUrl", () => {
    it("prefers a valid serverUrl and detects localhost vs public HTTPS", () => {
      expect(getFullWebhookUrl("https://api.nexora.dev/api/v1/github/webhooks")).toEqual({
        url: "https://api.nexora.dev/api/v1/github/webhooks",
        isLocal: false,
      });
      expect(getFullWebhookUrl("http://localhost:3000/api/v1/github/webhooks")).toEqual({
        url: "http://localhost:3000/api/v1/github/webhooks",
        isLocal: true,
      });
      expect(getFullWebhookUrl("http://127.0.0.1:3000/api/v1/github/webhooks")).toEqual({
        url: "http://127.0.0.1:3000/api/v1/github/webhooks",
        isLocal: true,
      });
      expect(getFullWebhookUrl("http://[::1]:3000/api/v1/github/webhooks")).toEqual({
        url: "http://[::1]:3000/api/v1/github/webhooks",
        isLocal: true,
      });
    });

    it("resolves relative GITHUB_WEBHOOK_URL against window.location.origin", () => {
      githubApiMock.GITHUB_WEBHOOK_URL = "/api/v1/github/webhooks";
      const result = getFullWebhookUrl(null);
      expect(result.url).toBe(`${window.location.origin}/api/v1/github/webhooks`);
      expect(result.isLocal).toBe(
        ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname)
      );
    });

    it("falls back to origin + /api/v1/github/webhooks when env and serverUrl are empty", () => {
      githubApiMock.GITHUB_WEBHOOK_URL = "";
      expect(getFullWebhookUrl(undefined).url).toBe(
        `${window.location.origin}/api/v1/github/webhooks`
      );
    });
  });
});
