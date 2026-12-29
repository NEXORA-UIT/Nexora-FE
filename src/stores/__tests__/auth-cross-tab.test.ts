import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import { apiClient, _resetClientStateForTesting } from "@/apis/client";
import {
  _authSyncTesting,
  registerOnClearAuth,
  useAuthStore,
} from "@/stores/auth.store";
import type { UserProfile } from "@/types";

const mockUser: UserProfile = {
  id: "user-1",
  email: "owner@nexora.demo",
  fullName: "Nexora Owner",
  avatarUrl: null,
  status: "ACTIVE",
  systemRole: "USER",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("cross-tab logout synchronization", () => {
  beforeEach(() => {
    localStorage.clear();
    _resetClientStateForTesting();
    _authSyncTesting.resetDedupe();
    useAuthStore.setState({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
    });
    vi.restoreAllMocks();
  });

  it("clears auth and runs cleanup callbacks immediately on remote storage logout event without looping or carrying tokens", () => {
    const cleanupSpy = vi.fn();
    const unsub = registerOnClearAuth(cleanupSpy);
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    try {
      useAuthStore.getState().setAuth({
        accessToken: "at-secret-123",
        refreshToken: "rt-secret-456",
        expiresIn: 900,
        user: mockUser,
      });
      setItemSpy.mockClear();

      const payload = JSON.stringify({
        type: "LOGOUT",
        eventId: "evt-remote-1",
        sourceTabId: "other-tab-id",
        sentAt: Date.now() + 10,
        userId: mockUser.id,
      });

      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "nexora_auth_logout",
          newValue: payload,
        })
      );

      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().accessToken).toBeNull();
      expect(cleanupSpy).toHaveBeenCalledTimes(1);

      // Remote logout must NOT re-broadcast nexora_auth_logout (prevents echo loops).
      expect(setItemSpy.mock.calls.some(([key]) => key === "nexora_auth_logout")).toBe(false);
    } finally {
      unsub();
    }
  });

  it("broadcasts token-free logout marker only on explicit local logout", () => {
    useAuthStore.getState().setAuth({
      accessToken: "at-never-broadcast",
      refreshToken: "rt-never-broadcast",
      expiresIn: 900,
      user: mockUser,
    });

    useAuthStore.getState().clearAuth({ broadcast: true });

    const raw = localStorage.getItem("nexora_auth_logout");
    expect(raw).not.toBeNull();
    expect(raw!).not.toContain("at-never-broadcast");
    expect(raw!).not.toContain("rt-never-broadcast");
    const parsed = JSON.parse(raw!) as Record<string, unknown>;
    expect(parsed.type).toBe("LOGOUT");
    expect(parsed.sourceTabId).toBe(_authSyncTesting.getTabId());
  });

  it("does not broadcast cross-tab logout on automatic local clearAuth()", () => {
    useAuthStore.getState().setAuth({
      accessToken: "at-local-clear",
      refreshToken: "rt-local-clear",
      expiresIn: 900,
      user: mockUser,
    });

    useAuthStore.getState().clearAuth();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(localStorage.getItem("nexora_auth_logout")).toBeNull();
  });

  it("ignores stale logout broadcast from before a newer login session", () => {
    useAuthStore.getState().setAuth({
      accessToken: "at-new-session",
      refreshToken: "",
      expiresIn: 900,
      user: mockUser,
    });
    const loginTime = Date.now() + 1000;
    _authSyncTesting.setSessionStartedAt(loginTime);

    _authSyncTesting.handleRemoteLogout({
      type: "LOGOUT",
      eventId: "evt-stale-1",
      sourceTabId: "other-tab-id",
      sentAt: loginTime - 500,
      userId: mockUser.id,
    });

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().accessToken).toBe("at-new-session");
  });

  it("prevents an in-flight token refresh from restoring session after remote logout", async () => {
    useAuthStore.getState().setAuth({
      accessToken: "expired-at",
      refreshToken: "",
      expiresIn: 900,
      user: mockUser,
    });

    let resolveRefresh: ((val: unknown) => void) | null = null;
    const postSpy = vi.spyOn(axios, "post").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        })
    );

    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      throw Object.assign(new Error("Unauthorized"), {
        isAxiosError: true,
        config,
        response: {
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          config,
          data: { error: { code: "UNAUTHORIZED", message: "Expired" } },
        },
      });
    };

    try {
      const pendingRequest = apiClient.get("/auth/me");
      const settled = expect(pendingRequest).rejects.toMatchObject({
        code: "AUTH_SESSION_CHANGED",
        status: 409,
      });

      await vi.waitFor(() => {
        expect(postSpy).toHaveBeenCalledTimes(1);
        expect(resolveRefresh).toBeTypeOf("function");
      });

      // Sibling tab logs out while /auth/refresh is still in flight.
      _authSyncTesting.handleRemoteLogout({
        type: "LOGOUT",
        eventId: "evt-inflight-1",
        sourceTabId: "other-tab-id",
        sentAt: Date.now() + 10,
        userId: mockUser.id,
      });

      expect(useAuthStore.getState().isAuthenticated).toBe(false);

      resolveRefresh!({
        data: {
          success: true,
          data: {
            accessToken: "revived-at",
            expiresIn: 900,
            user: mockUser,
          },
        },
      });

      await settled;
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().accessToken).toBeNull();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it("clears auth when a logout message arrives via BroadcastChannel from another tab", async () => {
    if (typeof BroadcastChannel === "undefined") {
      return;
    }
    const cleanupSpy = vi.fn();
    const unsub = registerOnClearAuth(cleanupSpy);
    const siblingChannel = new BroadcastChannel("nexora_auth_events");

    try {
      useAuthStore.getState().setAuth({
        accessToken: "at-bc-test",
        refreshToken: "",
        expiresIn: 900,
        user: mockUser,
      });

      siblingChannel.postMessage({
        type: "LOGOUT",
        eventId: "evt-bc-1",
        sourceTabId: "sibling-tab-bc",
        sentAt: Date.now() + 10,
        userId: mockUser.id,
      });

      await vi.waitFor(() => {
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
      });
      expect(useAuthStore.getState().accessToken).toBeNull();
      expect(cleanupSpy).toHaveBeenCalledTimes(1);
    } finally {
      siblingChannel.close();
      unsub();
    }
  });

  it("does not broadcast logout when automatic /auth/refresh returns 401 (losing tab)", async () => {
    useAuthStore.getState().setAuth({
      accessToken: "expired-at",
      refreshToken: "",
      expiresIn: 900,
      user: mockUser,
    });
    localStorage.removeItem("nexora_auth_logout");

    vi.spyOn(axios, "post").mockRejectedValueOnce(
      Object.assign(new Error("Refresh unauthorized"), {
        isAxiosError: true,
        response: {
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          data: { error: { code: "UNAUTHORIZED", message: "Token reused" } },
        },
      })
    );

    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      throw Object.assign(new Error("Unauthorized"), {
        isAxiosError: true,
        config,
        response: {
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          config,
          data: { error: { code: "UNAUTHORIZED", message: "Expired" } },
        },
      });
    };

    try {
      await expect(apiClient.get("/auth/me")).rejects.toMatchObject({ status: 401 });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(localStorage.getItem("nexora_auth_logout")).toBeNull();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it.each([
    {
      name: "adopts the recorded successor",
      snapshotId: "next",
      from: "current",
      to: "next",
      refreshes: false,
    },
    {
      name: "refreshes when a delayed profile write restores an older snapshot",
      snapshotId: "older",
      from: "current",
      to: "next",
      refreshes: true,
    },
    {
      name: "refreshes when rotation came from a different session",
      snapshotId: "next",
      from: "unrelated",
      to: "next",
      refreshes: true,
    },
    {
      name: "refreshes when the recorded successor is expired",
      snapshotId: "next",
      from: "current",
      to: "next",
      refreshes: true,
      expired: true,
    },
  ])("$name under Web Locks", async ({ snapshotId, from, to, refreshes, expired }) => {
    function token(refreshTokenId: string, isExpired = false) {
      const exp = Math.floor(Date.now() / 1000) + (isExpired ? -60 : 900);
      return `header.${btoa(JSON.stringify({ userId: mockUser.id, refreshTokenId, exp })).replace(/=+$/, "")}.signature`;
    }
    const currentToken = token("current");
    const snapshotToken = token(snapshotId, expired);
    const serverToken = token("server");
    useAuthStore.getState().setAuth({
      accessToken: currentToken,
      refreshToken: "",
      expiresIn: 900,
      user: mockUser,
    });

    const originalLocks = Object.getOwnPropertyDescriptor(navigator, "locks");
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: async (_name: string, callback: () => Promise<unknown>) => {
          localStorage.setItem(
            "nexora_auth_rotation",
            JSON.stringify({ userId: mockUser.id, from, to })
          );
          localStorage.setItem(
            "nexora_auth",
            JSON.stringify({
              state: { isAuthenticated: true, accessToken: snapshotToken, user: mockUser },
              version: 1,
            })
          );
          return callback();
        },
      },
    });

    const postSpy = vi.spyOn(axios, "post").mockResolvedValueOnce({
      data: { data: { accessToken: serverToken, expiresIn: 900, user: mockUser } },
    });
    const expectedToken = refreshes ? serverToken : snapshotToken;
    const originalAdapter = apiClient.defaults.adapter;
    let attempt = 0;
    apiClient.defaults.adapter = async (config) => {
      attempt += 1;
      if (attempt === 1 || config.headers.Authorization !== `Bearer ${expectedToken}`) {
        throw Object.assign(new Error("Unauthorized"), {
          isAxiosError: true,
          config,
          response: {
            status: 401,
            statusText: "Unauthorized",
            headers: {},
            config,
            data: { error: { code: "UNAUTHORIZED", message: "Expired" } },
          },
        });
      }
      return { data: { success: true }, status: 200, statusText: "OK", headers: {}, config };
    };

    try {
      await expect(apiClient.get("/auth/me")).resolves.toMatchObject({ status: 200 });
      expect(postSpy).toHaveBeenCalledTimes(refreshes ? 1 : 0);
      expect(useAuthStore.getState().accessToken).toBe(expectedToken);
      expect(localStorage.getItem("nexora_auth_logout")).toBeNull();
      if (refreshes) {
        expect(JSON.parse(localStorage.getItem("nexora_auth_rotation")!)).toEqual({
          userId: mockUser.id,
          from: "current",
          to: "server",
        });
      }
    } finally {
      apiClient.defaults.adapter = originalAdapter;
      if (originalLocks) Object.defineProperty(navigator, "locks", originalLocks);
      else Reflect.deleteProperty(navigator, "locks");
    }
  });
});
