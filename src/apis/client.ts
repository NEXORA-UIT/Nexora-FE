import axios, { type AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "@/stores/auth.store";
import type { ApiErrorResponse, AuthTokens } from "@/types";

export class ApiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: Array<{ field?: string; message: string }>;

  constructor(
    message: string,
    code: string = "UNKNOWN_ERROR",
    status: number = 500,
    details?: Array<{ field?: string; message: string }>
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/v1";

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
  timeout: 15000,
});

type SessionRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
  _authSession?: number;
};

const sessionChangedError = () =>
  new ApiError("Your session changed. Please try again.", "AUTH_SESSION_CHANGED", 409);

let sessionGeneration = 0;
let expectedRotation: {
  previousRefreshToken: string | null;
  nextRefreshToken: string | null;
  nextAccessToken: string | null;
  userId: string | null;
} | null = null;
let refreshFlight: { session: number; promise: Promise<void> } | null = null;

export function getAuthSessionGeneration(): number {
  return sessionGeneration;
}

// A successful refresh rotates credentials inside the same login session.
// Login/logout or account switch outside this refresh path starts a new request generation,
// including in HttpOnly cookie-only mode where refreshToken remains null.
useAuthStore.subscribe((state, previous) => {
  const sameAuthSession =
    state.isAuthenticated === previous.isAuthenticated &&
    (state.user?.id ?? null) === (previous.user?.id ?? null) &&
    (state.refreshToken ?? null) === (previous.refreshToken ?? null) &&
    (state.accessToken ?? null) === (previous.accessToken ?? null);
  if (sameAuthSession) return;
  if (
    expectedRotation &&
    state.isAuthenticated &&
    expectedRotation.previousRefreshToken === (previous.refreshToken ?? null) &&
    expectedRotation.nextRefreshToken === (state.refreshToken ?? null) &&
    expectedRotation.nextAccessToken === (state.accessToken ?? null) &&
    expectedRotation.userId === (state.user?.id ?? null)
  ) {
    return;
  }
  sessionGeneration++;
  refreshFlight = null;
});

const AUTH_ROTATION_STORAGE_KEY = "nexora_auth_rotation";

type AccessTokenSession = {
  userId: string;
  refreshTokenId: string;
  exp: number;
};

function readAccessTokenSession(token: string | null): AccessTokenSession | null {
  try {
    const payload = token?.split(".")[1];
    if (!payload) return null;
    // These claims correlate browser state only. The server verifies the bearer token.
    const claims = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/"))
    ) as Partial<AccessTokenSession> | null;
    if (
      typeof claims?.userId !== "string" ||
      typeof claims.refreshTokenId !== "string" ||
      typeof claims.exp !== "number" ||
      !Number.isFinite(claims.exp)
    ) {
      return null;
    }
    return { userId: claims.userId, refreshTokenId: claims.refreshTokenId, exp: claims.exp };
  } catch {
    return null;
  }
}

function recordAuthRotation(tokenBefore: string | null, tokens: AuthTokens): void {
  const previous = readAccessTokenSession(tokenBefore);
  const next = readAccessTokenSession(tokens.accessToken);
  if (
    !previous ||
    !next ||
    previous.userId !== next.userId ||
    next.userId !== tokens.user?.id ||
    previous.refreshTokenId === next.refreshTokenId
  ) {
    return;
  }
  try {
    window.localStorage.setItem(
      AUTH_ROTATION_STORAGE_KEY,
      JSON.stringify({
        userId: next.userId,
        from: previous.refreshTokenId,
        to: next.refreshTokenId,
      })
    );
  } catch {
    // If storage is unavailable, each tab can still refresh through the cookie.
  }
}

function readPersistedRotatedAuth(
  tokenBefore: string | null,
  userIdBefore: string | null
): { accessToken: string; user: AuthTokens["user"] } | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const previous = readAccessTokenSession(tokenBefore);
    if (!previous || previous.userId !== userIdBefore) return null;
    const rotation = JSON.parse(
      window.localStorage.getItem(AUTH_ROTATION_STORAGE_KEY) ?? "null"
    ) as { userId?: unknown; from?: unknown; to?: unknown } | null;
    if (
      rotation?.userId !== userIdBefore ||
      rotation.from !== previous.refreshTokenId ||
      typeof rotation.to !== "string" ||
      rotation.to === rotation.from
    ) {
      return null;
    }

    const raw = window.localStorage.getItem("nexora_auth");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      state?: {
        isAuthenticated?: boolean;
        accessToken?: string | null;
        user?: AuthTokens["user"] | null;
      };
    };
    const state = parsed?.state;
    if (
      !state?.isAuthenticated ||
      !state.accessToken ||
      state.accessToken === tokenBefore ||
      !state.user ||
      (state.user.id ?? null) !== userIdBefore
    ) {
      return null;
    }
    const candidate = readAccessTokenSession(state.accessToken);
    if (
      candidate?.userId !== userIdBefore ||
      candidate.refreshTokenId !== rotation.to ||
      candidate.exp * 1000 <= Date.now()
    ) {
      return null;
    }
    return { accessToken: state.accessToken, user: state.user };
  } catch {
    return null;
  }
}

function adoptRotatedAuth(
  previousRefreshToken: string | null,
  rotated: { accessToken: string; user: AuthTokens["user"] },
): void {
  expectedRotation = {
    previousRefreshToken,
    nextRefreshToken: null,
    nextAccessToken: rotated.accessToken,
    userId: rotated.user?.id ?? null,
  };
  try {
    useAuthStore.setState({
      accessToken: rotated.accessToken,
      refreshToken: null,
      user: rotated.user,
      isAuthenticated: true,
    });
  } finally {
    expectedRotation = null;
  }
}

async function runWithCrossTabRefreshLock(task: () => Promise<void>): Promise<void> {
  if (
    typeof navigator !== "undefined" &&
    navigator.locks &&
    typeof navigator.locks.request === "function"
  ) {
    await navigator.locks.request("nexora_auth_refresh", () => task());
    return;
  }
  await task();
}

function refreshSession(session: number, refreshToken: string | null): Promise<void> {
  if (refreshFlight?.session === session) return refreshFlight.promise;
  const flight = { session, promise: Promise.resolve() };
  const tokenBefore = useAuthStore.getState().accessToken;
  const userIdBefore = useAuthStore.getState().user?.id ?? null;

  flight.promise = runWithCrossTabRefreshLock(async () => {
    if (session !== sessionGeneration) throw sessionChangedError();

    // If a sibling tab rotated the HttpOnly cookie while we waited for the lock,
    // adopt the new accessToken instead of sending a stale single-use refresh.
    const alreadyRotated = readPersistedRotatedAuth(tokenBefore, userIdBefore);
    if (alreadyRotated) {
      adoptRotatedAuth(refreshToken ?? null, alreadyRotated);
      return;
    }

    try {
      const response = await axios.post<{ success: boolean; data: AuthTokens }>(
        `${API_BASE_URL}/auth/refresh`,
        refreshToken ? { refreshToken } : {},
        { timeout: 15000, withCredentials: true }
      );
      if (session !== sessionGeneration) throw sessionChangedError();
      const tokens = response.data.data;
      expectedRotation = {
        previousRefreshToken: refreshToken ?? null,
        nextRefreshToken: tokens.refreshToken ?? null,
        nextAccessToken: tokens.accessToken ?? null,
        userId: tokens.user?.id ?? null,
      };
      try {
        useAuthStore.getState().setAuth(tokens);
        recordAuthRotation(tokenBefore, tokens);
      } finally {
        expectedRotation = null;
      }
    } catch (cause) {
      if (session !== sessionGeneration) throw sessionChangedError();
      const error = axios.isAxiosError(cause)
        ? transformAxiosError(cause as AxiosError<ApiErrorResponse>)
        : cause instanceof ApiError
          ? cause
          : new ApiError(
              cause instanceof Error ? cause.message : "Token refresh failed",
              "REFRESH_FAILED",
              0
            );
      // Network/timeout/rate-limit/server failures do not prove the session invalid.
      if (axios.isAxiosError(cause) && cause.response?.status === 401) {
        // Without Web Locks, a sibling tab may still have won the single-use cookie race.
        const rotatedBySibling = readPersistedRotatedAuth(tokenBefore, userIdBefore);
        if (rotatedBySibling) {
          adoptRotatedAuth(refreshToken ?? null, rotatedBySibling);
          return;
        }
        // Clear locally only — never broadcast logout to sibling tabs on automatic 401.
        useAuthStore.getState().clearAuth({ broadcast: false });
      }
      throw error;
    }
  }).finally(() => {
    // An old account's completion must not release the new account's flight.
    if (refreshFlight === flight) refreshFlight = null;
  });
  refreshFlight = flight;
  return flight.promise;
}

export const _resetClientStateForTesting = () => {
  refreshFlight = null;
};

// Request Interceptor: Attach Access Token
apiClient.interceptors.request.use(
  (config: SessionRequestConfig) => {
    const { accessToken } = useAuthStore.getState();
    if (config._authSession !== undefined && config._authSession !== sessionGeneration) {
      throw sessionChangedError();
    }
    config._authSession = sessionGeneration;
    if (accessToken && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Error Transformation & Token Refresh
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorResponse>) => {
    if (error instanceof ApiError) return Promise.reject(error);
    const originalRequest = error.config as SessionRequestConfig;

    const status = error.response?.status;
    const url = originalRequest?.url || "";

    // Check if 401 should trigger token refresh (exclude auth endpoints or credential errors)
    const isAuthRoute =
      url.includes("/auth/login") ||
      url.includes("/auth/register") ||
      url.includes("/auth/refresh") ||
      (url.includes("/auth/change-password") &&
        error.response?.data?.error?.code === "INVALID_CREDENTIALS");

    if (status === 401 && !originalRequest?._retry && !isAuthRoute) {
      const { refreshToken, isAuthenticated } = useAuthStore.getState();

      if (
        originalRequest?._authSession !== undefined &&
        originalRequest._authSession !== sessionGeneration
      ) {
        return Promise.reject(sessionChangedError());
      }

      if (!refreshToken && !isAuthenticated) {
        useAuthStore.getState().clearAuth();
        return Promise.reject(transformAxiosError(error));
      }

      originalRequest._retry = true;
      const session = sessionGeneration;
      originalRequest._authSession = session;
      const currentToken = useAuthStore.getState().accessToken;
      // Another request may already have refreshed this session while this 401 was in flight.
      if (
        !currentToken ||
        !originalRequest.headers.Authorization ||
        originalRequest.headers.Authorization === `Bearer ${currentToken}`
      ) {
        await refreshSession(session, refreshToken);
      }
      if (session !== sessionGeneration) throw sessionChangedError();
      originalRequest.headers.Authorization = `Bearer ${useAuthStore.getState().accessToken}`;
      return apiClient(originalRequest);
    }

    return Promise.reject(transformAxiosError(error));
  }
);

function transformAxiosError(error: AxiosError<ApiErrorResponse>): ApiError {
  if (axios.isCancel(error) || error.code === "ERR_CANCELED") {
    return new ApiError("Request canceled.", "ERR_CANCELED", 0);
  }
  const responseData = error.response?.data;
  const status = error.response?.status || 500;

  if (responseData && typeof responseData === "object" && "error" in responseData) {
    const errObj = responseData.error;
    return new ApiError(
      errObj.message || "An unexpected error occurred",
      errObj.code || "API_ERROR",
      status,
      errObj.details
    );
  }

  if (error.code === "ECONNABORTED" || error.message.includes("timeout")) {
    return new ApiError("Request timed out. Please try again.", "REQUEST_TIMEOUT", 408);
  }

  if (!error.response) {
    return new ApiError(
      "Unable to connect to the server. Please check your network connection or try again.",
      "NETWORK_ERROR",
      0
    );
  }

  if (
    status >= 500 &&
    (!responseData || typeof responseData !== "object" || !("error" in responseData))
  ) {
    return new ApiError(
      "Unable to reach the backend service. Please ensure the backend is running.",
      "BACKEND_UNAVAILABLE",
      status
    );
  }

  return new ApiError(error.message || "Server communication error", "UNKNOWN_ERROR", status);
}
