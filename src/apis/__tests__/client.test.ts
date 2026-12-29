import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import {
  apiClient,
  ApiError,
  getAuthSessionGeneration,
  _resetClientStateForTesting,
} from "../client";
import { useAuthStore } from "@/stores/auth.store";

function createAxiosError(
  status: number,
  message: string,
  data?: unknown,
  requestConfig?: InternalAxiosRequestConfig
): AxiosError {
  const config =
    requestConfig ||
    ({
      headers: new axios.AxiosHeaders(),
      url: "/api/v1/test-resource",
      method: "get",
    } as InternalAxiosRequestConfig);

  const response: AxiosResponse = {
    data: data ?? { error: { code: "UNAUTHORIZED", message } },
    status,
    statusText: status === 401 ? "Unauthorized" : "Error",
    headers: {},
    config,
  };

  const err = new AxiosError(message, AxiosError.ERR_BAD_REQUEST, config, {}, response);
  err.response = response;
  return err;
}

describe("apiClient Interceptors & Refresh Queue Suite", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearAuth();
    if (_resetClientStateForTesting) {
      _resetClientStateForTesting();
    }
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  describe("Request Interceptor", () => {
    it("attaches Authorization header when accessToken exists in store", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "valid-token-abc",
        refreshToken: "refresh-token-xyz",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "test@nexora.io",
          fullName: "Test User",
          avatarUrl: null,
          status: "ACTIVE",
          createdAt: "2026-10-09T00:00:00.000Z",
          updatedAt: "2026-10-09T00:00:00.000Z",
        },
      });

      let capturedConfig: InternalAxiosRequestConfig | undefined;
      apiClient.defaults.adapter = async (config) => {
        capturedConfig = config;
        return {
          data: { success: true },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      const response = await apiClient.get("/test-endpoint");
      expect(response.status).toBe(200);
      expect(capturedConfig).toBeDefined();
      expect(capturedConfig?.headers?.Authorization).toBe("Bearer valid-token-abc");
    });

    it("does not attach Authorization header when accessToken is absent", async () => {
      let capturedConfig: InternalAxiosRequestConfig | undefined;
      apiClient.defaults.adapter = async (config) => {
        capturedConfig = config;
        return {
          data: { success: true },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      await apiClient.get("/test-endpoint");
      expect(capturedConfig).toBeDefined();
      expect(capturedConfig?.headers?.Authorization).toBeUndefined();
    });
  });

  describe("Response Interceptor & Token Refresh", () => {
    it("attempts cookie refresh on 401 when refreshToken is null and clears auth if refresh returns 401", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "expired-token",
        refreshToken: null as unknown as string,
        expiresIn: 900,
        user: null as unknown as import("@/types").UserProfile,
      });

      apiClient.defaults.adapter = async () => {
        throw createAxiosError(401, "Token expired");
      };
      vi.spyOn(axios, "post").mockRejectedValueOnce(createAxiosError(401, "No refresh cookie"));

      await expect(apiClient.get("/test-resource")).rejects.toThrow(ApiError);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().accessToken).toBeNull();
    });

    it("rotates cleanly in cookie-only mode when refresh response omits refreshToken", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "expired-token",
        refreshToken: null as unknown as string,
        expiresIn: 900,
        user: { id: "u-cookie", email: "a@b.c", fullName: "A" } as import("@/types").UserProfile,
      });

      let calls = 0;
      apiClient.defaults.adapter = async (config) => {
        calls += 1;
        if (calls === 1) throw createAxiosError(401, "Token expired");
        return {
          data: { ok: true },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };
      vi.spyOn(axios, "post").mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            accessToken: "fresh-token",
            expiresIn: 900,
            user: { id: "u-cookie", email: "a@b.c", fullName: "A" },
          },
        },
      });

      const res = await apiClient.get("/test-resource");
      expect(res.data).toEqual({ ok: true });
      expect(useAuthStore.getState().accessToken).toBe("fresh-token");
      expect(useAuthStore.getState().refreshToken).toBeNull();
    });

    it("transparently refreshes token on 401, updates auth store, and retries request", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "expired-token",
        refreshToken: "valid-refresh-token",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "user@nexora.io",
          fullName: "User One",
          avatarUrl: null,
          status: "ACTIVE",
          createdAt: "2026-10-09T00:00:00.000Z",
          updatedAt: "2026-10-09T00:00:00.000Z",
        },
      });

      let attempts = 0;
      apiClient.defaults.adapter = async (config) => {
        attempts += 1;
        if (attempts === 1) {
          throw createAxiosError(401, "Token expired");
        }
        return {
          data: { success: true, message: "Retried successfully" },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      const spyRefreshPost = vi.spyOn(axios, "post").mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            accessToken: "new-fresh-access-token",
            refreshToken: "new-fresh-refresh-token",
            expiresIn: 900,
            user: useAuthStore.getState().user,
          },
        },
      });

      const response = await apiClient.get("/test-resource");

      expect(spyRefreshPost).toHaveBeenCalledTimes(1);
      expect(spyRefreshPost).toHaveBeenCalledWith(
        "/api/v1/auth/refresh",
        { refreshToken: "valid-refresh-token" },
        { timeout: 15000, withCredentials: true }
      );
      expect(attempts).toBe(2);
      expect(response.data.message).toBe("Retried successfully");
      expect(useAuthStore.getState().accessToken).toBe("new-fresh-access-token");
      expect(useAuthStore.getState().refreshToken).toBe("new-fresh-refresh-token");
    });

    it("queues concurrent 401 requests, calls refresh once, and retries all queued requests", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "expired-token",
        refreshToken: "valid-refresh-token",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "user@nexora.io",
          fullName: "User One",
          avatarUrl: null,
          status: "ACTIVE",
          createdAt: "2026-10-09T00:00:00.000Z",
          updatedAt: "2026-10-09T00:00:00.000Z",
        },
      });

      let requestCount = 0;
      apiClient.defaults.adapter = async (config) => {
        requestCount += 1;
        // First 3 calls fail with 401
        if (requestCount <= 3) {
          throw createAxiosError(401, "Unauthorized");
        }
        // Retried calls succeed
        return {
          data: { success: true, url: config.url },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      // Add delay to refresh to simulate network latency and ensure queueing
      const spyRefreshPost = vi.spyOn(axios, "post").mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return {
          data: {
            success: true,
            data: {
              accessToken: "new-token-batch",
              refreshToken: "new-refresh-batch",
              expiresIn: 900,
              user: useAuthStore.getState().user,
            },
          },
        };
      });

      // Fire 3 simultaneous requests
      const [res1, res2, res3] = await Promise.all([
        apiClient.get("/res-1"),
        apiClient.get("/res-2"),
        apiClient.get("/res-3"),
      ]);

      expect(spyRefreshPost).toHaveBeenCalledTimes(1);
      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(res3.status).toBe(200);
      expect(useAuthStore.getState().accessToken).toBe("new-token-batch");
    });

    it("rejects all queued requests with ApiError and clears auth when refresh fails", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "expired-token",
        refreshToken: "invalid-refresh-token",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "user@nexora.io",
          fullName: "User One",
          avatarUrl: null,
          status: "ACTIVE",
          createdAt: "2026-10-09T00:00:00.000Z",
          updatedAt: "2026-10-09T00:00:00.000Z",
        },
      });

      apiClient.defaults.adapter = async () => {
        throw createAxiosError(401, "Unauthorized");
      };

      const refreshAxiosError = createAxiosError(401, "Refresh token expired or invalid", {
        error: { code: "REFRESH_TOKEN_EXPIRED", message: "Refresh token has expired" },
      });

      vi.spyOn(axios, "post").mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        throw refreshAxiosError;
      });

      // Fire 2 concurrent requests that will be queued
      const results = await Promise.allSettled([apiClient.get("/res-1"), apiClient.get("/res-2")]);

      expect(results[0].status).toBe("rejected");
      expect(results[1].status).toBe("rejected");

      const err0 = (results[0] as PromiseRejectedResult).reason;
      const err1 = (results[1] as PromiseRejectedResult).reason;

      expect(err0).toBeInstanceOf(ApiError);
      expect(err1).toBeInstanceOf(ApiError);
      expect(err0.code).toBe("REFRESH_TOKEN_EXPIRED");
      expect(err1.code).toBe("REFRESH_TOKEN_EXPIRED");
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().accessToken).toBeNull();
    });

    it("normalizes errors to ApiError if retried queued request fails after successful refresh", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "expired-token",
        refreshToken: "valid-refresh-token",
        expiresIn: 900,
        user: null as unknown as import("@/types").UserProfile,
      });

      apiClient.defaults.adapter = async (config) => {
        const authHeader = (config.headers?.Authorization as string) || "";
        if (!authHeader.includes("new-token-ok")) {
          // Initial calls before refresh fail with 401
          throw createAxiosError(401, "Unauthorized", undefined, config);
        }
        if (config.url?.includes("res-fail")) {
          // Retried call fails with 403 Forbidden
          throw createAxiosError(
            403,
            "Access Denied",
            {
              error: { code: "FORBIDDEN", message: "Access Denied" },
            },
            config
          );
        }
        return {
          data: { success: true },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      vi.spyOn(axios, "post").mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return {
          data: {
            success: true,
            data: {
              accessToken: "new-token-ok",
              refreshToken: "new-refresh-ok",
              expiresIn: 900,
            },
          },
        };
      });

      const [res1, res2] = await Promise.allSettled([
        apiClient.get("/res-ok"),
        apiClient.get("/res-fail"),
      ]);

      expect(res1.status).toBe("fulfilled");
      expect(res2.status).toBe("rejected");

      const failError = (res2 as PromiseRejectedResult).reason;
      expect(failError).toBeInstanceOf(ApiError);
      expect(failError.code).toBe("FORBIDDEN");
      expect(failError.status).toBe(403);
    });

    it("keeps the session when refresh fails without a server response", async () => {
      useAuthStore.getState().setAuth({
        accessToken: "expired-token",
        refreshToken: "valid-refresh-token",
        expiresIn: 900,
        user: null as unknown as import("@/types").UserProfile,
      });

      apiClient.defaults.adapter = async (config) => {
        throw createAxiosError(401, "Unauthorized", undefined, config);
      };

      vi.spyOn(axios, "post").mockRejectedValueOnce(
        new Error("Network connection dropped abruptly")
      );

      await expect(apiClient.get("/res-network-drop")).rejects.toThrow(ApiError);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().accessToken).toBe("expired-token");
    });

    it.each([0, 408, 429, 500, 503])(
      "keeps auth and rejects every waiting mutation without replay when refresh fails with %s",
      async (status) => {
        useAuthStore.setState({
          accessToken: "access-a",
          refreshToken: "refresh-a",
          isAuthenticated: true,
        });
        let rejectRefresh!: (reason: unknown) => void;
        const refresh = vi.spyOn(axios, "post").mockImplementation(
          () =>
            new Promise((_resolve, reject) => {
              rejectRefresh = reject;
            })
        );
        const requests: string[] = [];
        apiClient.defaults.adapter = async (config) => {
          requests.push(config.url!);
          throw createAxiosError(401, "Expired", undefined, config);
        };
        const result = Promise.allSettled([
          apiClient.post("/cards", { title: "Draft" }),
          apiClient.patch("/cards/one", { title: "Edited" }),
        ]);
        await vi.waitFor(() => expect(requests).toHaveLength(2));
        const failure =
          status === 0
            ? new AxiosError("Network Error", "ERR_NETWORK")
            : status === 408
              ? new AxiosError("timeout", "ECONNABORTED")
              : createAxiosError(status, "Temporary failure");
        rejectRefresh(failure);
        const settled = await result;
        expect(settled.map((item) => item.status)).toEqual(["rejected", "rejected"]);
        for (const item of settled)
          expect((item as PromiseRejectedResult).reason).toMatchObject({ status });
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(requests).toEqual(["/cards", "/cards/one"]);
        expect(useAuthStore.getState()).toMatchObject({
          accessToken: "access-a",
          refreshToken: "refresh-a",
          isAuthenticated: true,
        });
      }
    );

    it("retries a delayed same-session 401 with the rotated token without refreshing twice", async () => {
      useAuthStore.setState({
        accessToken: "access-a",
        refreshToken: "refresh-a",
        isAuthenticated: true,
      });
      let rejectLate!: (reason: unknown) => void;
      let lateConfig!: InternalAxiosRequestConfig;
      const attempts: string[] = [];
      const refresh = vi.spyOn(axios, "post").mockResolvedValue({
        data: {
          data: {
            accessToken: "new-a",
            refreshToken: "new-refresh-a",
            user: null,
            expiresIn: 900,
          },
        },
      });
      apiClient.defaults.adapter = async (config) => {
        attempts.push(`${config.url}:${config.headers.Authorization}`);
        if (config.headers.Authorization === "Bearer new-a")
          return { data: {}, status: 200, statusText: "OK", headers: {}, config };
        if (config.url === "/late")
          return new Promise((_resolve, reject) => {
            rejectLate = reject;
            lateConfig = config;
          });
        throw createAxiosError(401, "Expired", undefined, config);
      };
      const late = Promise.allSettled([apiClient.post("/late", { title: "Draft" })]);
      await apiClient.get("/fast");
      rejectLate(createAxiosError(401, "Delayed expired token", undefined, lateConfig));
      expect((await late)[0].status).toBe("fulfilled");
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(attempts.filter((item) => item.startsWith("/late"))).toEqual([
        "/late:Bearer access-a",
        "/late:Bearer new-a",
      ]);
    });

    it.each([
      { aFirst: true, aSuccess: false },
      { aFirst: true, aSuccess: true },
      { aFirst: false, aSuccess: false },
      { aFirst: false, aSuccess: true },
    ])(
      "isolates overlapping refresh flights (A first=$aFirst, A success=$aSuccess)",
      async ({ aFirst, aSuccess }) => {
        useAuthStore.setState({
          accessToken: "access-a",
          refreshToken: "refresh-a",
          isAuthenticated: true,
        });
        let rejectA!: (reason: unknown) => void;
        let resolveA!: (value: unknown) => void;
        let resolveB!: (value: unknown) => void;
        const refresh = vi.spyOn(axios, "post").mockImplementation((_url, data) => {
          if ((data as { refreshToken: string }).refreshToken === "refresh-a")
            return new Promise((resolve, reject) => {
              resolveA = resolve;
              rejectA = reject;
            });
          return new Promise((resolve) => {
            resolveB = resolve;
          });
        });
        apiClient.defaults.adapter = async (config) => {
          if (config.headers.Authorization === "Bearer new-b")
            return { data: {}, status: 200, statusText: "OK", headers: {}, config };
          throw createAxiosError(401, "Expired", undefined, config);
        };
        const old = Promise.allSettled([apiClient.get("/old")]);
        await vi.waitFor(() => expect(rejectA).toBeDefined());
        useAuthStore.getState().clearAuth();
        useAuthStore.setState({
          accessToken: "access-b",
          refreshToken: "refresh-b",
          isAuthenticated: true,
        });
        const current = Promise.allSettled([apiClient.get("/auth/me")]);
        await vi.waitFor(() => expect(resolveB).toBeDefined());
        const finishA = () =>
          aSuccess
            ? resolveA({
                data: {
                  data: {
                    accessToken: "new-a",
                    refreshToken: "new-refresh-a",
                    user: null,
                    expiresIn: 900,
                  },
                },
              })
            : rejectA(createAxiosError(401, "A revoked"));
        const finishB = () =>
          resolveB({
            data: {
              data: {
                accessToken: "new-b",
                refreshToken: "new-refresh-b",
                user: null,
                expiresIn: 900,
              },
            },
          });
        if (aFirst) {
          finishA();
          await old;
        } else {
          finishB();
          await current;
        }
        // A's cleanup must not release B's still-pending refresh flight.
        const extra = Promise.allSettled([apiClient.get("/another-b-read")]);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(refresh).toHaveBeenCalledTimes(2);
        if (aFirst) finishB();
        else finishA();
        expect((await old)[0].status).toBe("rejected");
        expect((await current)[0].status).toBe("fulfilled");
        expect((await extra)[0].status).toBe("fulfilled");
        expect(refresh).toHaveBeenCalledTimes(2);
        expect(useAuthStore.getState().accessToken).toBe("new-b");
      }
    );

    it("does not refresh or replay a previous account's delayed 401", async () => {
      useAuthStore.setState({
        accessToken: "access-a",
        refreshToken: "refresh-a",
        isAuthenticated: true,
      });
      let rejectRequest!: (reason: unknown) => void;
      let originalConfig!: InternalAxiosRequestConfig;
      const refresh = vi.spyOn(axios, "post");
      apiClient.defaults.adapter = (config) =>
        new Promise((_resolve, reject) => {
          originalConfig = config;
          rejectRequest = reject;
        });
      const result = Promise.allSettled([apiClient.post("/cards", { title: "Account A draft" })]);
      await vi.waitFor(() => expect(rejectRequest).toBeDefined());
      useAuthStore.setState({ accessToken: "access-b", refreshToken: "refresh-b" });
      refresh.mockRejectedValue(createAxiosError(401, "must not reach refresh"));
      rejectRequest(createAxiosError(401, "Delayed 401", undefined, originalConfig));
      expect((await result)[0].status).toBe("rejected");
      expect(refresh).not.toHaveBeenCalled();
      expect(useAuthStore.getState().accessToken).toBe("access-b");
    });

    it.each(["success", "invalid"])(
      "does not change a replacement session when old refresh returns %s",
      async (outcome) => {
        useAuthStore.setState({
          accessToken: "access-a",
          refreshToken: "refresh-a",
          isAuthenticated: true,
        });
        let resolveRefresh!: (value: unknown) => void;
        let rejectRefresh!: (reason: unknown) => void;
        vi.spyOn(axios, "post").mockImplementation(
          () =>
            new Promise((resolve, reject) => {
              resolveRefresh = resolve;
              rejectRefresh = reject;
            })
        );
        let attempts = 0;
        apiClient.defaults.adapter = async (config) => {
          attempts++;
          throw createAxiosError(401, "Expired", undefined, config);
        };
        const result = Promise.allSettled([
          apiClient.post("/cards", { title: "Account A draft" }),
          apiClient.get("/boards"),
        ]);
        await vi.waitFor(() => expect(attempts).toBe(2));
        useAuthStore.getState().clearAuth();
        useAuthStore.setState({
          accessToken: "access-b",
          refreshToken: "refresh-b",
          isAuthenticated: true,
        });
        if (outcome === "success")
          resolveRefresh({
            data: {
              success: true,
              data: {
                accessToken: "new-a",
                refreshToken: "new-refresh-a",
                expiresIn: 900,
                user: null,
              },
            },
          });
        else rejectRefresh(createAxiosError(401, "Old refresh revoked"));
        expect((await result).map((item) => item.status)).toEqual(["rejected", "rejected"]);
        expect(attempts).toBe(2);
        expect(useAuthStore.getState()).toMatchObject({
          accessToken: "access-b",
          refreshToken: "refresh-b",
          isAuthenticated: true,
        });
      }
    );

    it("never persists refreshToken in localStorage['nexora_auth']", () => {
      useAuthStore.getState().setAuth({
        accessToken: "access-persisted",
        refreshToken: "secret-refresh-token",
        expiresIn: 900,
        user: {
          id: "u-cookie-1",
          email: "cookie@nexora.io",
          fullName: "Cookie User",
          avatarUrl: null,
          status: "ACTIVE",
          createdAt: "2026-10-09T00:00:00.000Z",
          updatedAt: "2026-10-09T00:00:00.000Z",
        },
      });

      const raw = localStorage.getItem("nexora_auth");
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw!) as { state: Record<string, unknown> };
      expect(parsed.state.accessToken).toBe("access-persisted");
      expect(parsed.state.isAuthenticated).toBe(true);
      expect(parsed.state).not.toHaveProperty("refreshToken");
    });

    it("refreshes in HttpOnly cookie-only mode when refreshToken is null", async () => {
      const user = {
        id: "u-cookie-2",
        email: "cookie2@nexora.io",
        fullName: "Cookie Two",
        avatarUrl: null,
        status: "ACTIVE" as const,
        createdAt: "2026-10-09T00:00:00.000Z",
        updatedAt: "2026-10-09T00:00:00.000Z",
      };
      useAuthStore.setState({
        accessToken: "expired-cookie-access",
        refreshToken: null,
        isAuthenticated: true,
        user,
      });
      const initialGeneration = getAuthSessionGeneration();

      let attempts = 0;
      apiClient.defaults.adapter = async (config) => {
        attempts += 1;
        if (attempts === 1) {
          throw createAxiosError(401, "Token expired", undefined, config);
        }
        return {
          data: { success: true },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      const spyRefresh = vi.spyOn(axios, "post").mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            accessToken: "rotated-cookie-access",
            refreshToken: null,
            expiresIn: 900,
            user,
          },
        },
      });

      const response = await apiClient.get("/cookie-protected");
      expect(response.status).toBe(200);
      expect(spyRefresh).toHaveBeenCalledWith(
        "/api/v1/auth/refresh",
        {},
        { timeout: 15000, withCredentials: true }
      );
      expect(useAuthStore.getState().accessToken).toBe("rotated-cookie-access");
      expect(getAuthSessionGeneration()).toBe(initialGeneration);
    });

    it("increments sessionGeneration and cancels stale refresh on cookie-only logout/account switch", async () => {
      const userA = {
        id: "u-a",
        email: "a@nexora.io",
        fullName: "User A",
        avatarUrl: null,
        status: "ACTIVE" as const,
        createdAt: "2026-10-09T00:00:00.000Z",
        updatedAt: "2026-10-09T00:00:00.000Z",
      };
      useAuthStore.setState({
        accessToken: "cookie-access-a",
        refreshToken: null,
        isAuthenticated: true,
        user: userA,
      });

      let resolveRefresh!: (value: unknown) => void;
      vi.spyOn(axios, "post").mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveRefresh = resolve;
          })
      );
      apiClient.defaults.adapter = async (config) => {
        throw createAxiosError(401, "Expired", undefined, config);
      };

      const genBeforeLogout = getAuthSessionGeneration();
      const pending = Promise.allSettled([apiClient.get("/cookie-stale-resource")]);
      await vi.waitFor(() => expect(resolveRefresh).toBeDefined());

      // Simulate logout (e.g. another tab or user clicks sign out) while refreshToken is null
      useAuthStore.getState().clearAuth();
      expect(getAuthSessionGeneration()).toBeGreaterThan(genBeforeLogout);

      resolveRefresh({
        data: {
          success: true,
          data: {
            accessToken: "late-token-a",
            refreshToken: null,
            expiresIn: 900,
            user: userA,
          },
        },
      });

      const settled = await pending;
      expect(settled[0].status).toBe("rejected");
      expect((settled[0] as PromiseRejectedResult).reason).toMatchObject({
        code: "AUTH_SESSION_CHANGED",
        status: 409,
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().accessToken).toBeNull();
    });
  });
});
