import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { AuthState, AuthTokens, UserProfile } from "@/types";

type AuthClearCallback = () => void;
const clearAuthCallbacks = new Set<AuthClearCallback>();

const AUTH_LOGOUT_CHANNEL = "nexora_auth_events";
const AUTH_LOGOUT_STORAGE_KEY = "nexora_auth_logout";

export interface CrossTabLogoutMessage {
  type: "LOGOUT";
  eventId: string;
  sourceTabId: string;
  sentAt: number;
  userId: string | null;
}

function makeEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const TAB_ID = makeEventId();
let sessionStartedAt = 0;
let lastProcessedLogoutEventId: string | null = null;
let broadcastChannel: BroadcastChannel | null = null;
let suppressBroadcast = false;

function runLocalClearCallbacks(): void {
  clearAuthCallbacks.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore error in cleanup callback
    }
  });
}

function parseLogoutMessage(raw: unknown): CrossTabLogoutMessage | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== "object") return null;
  const candidate = obj as Partial<CrossTabLogoutMessage>;
  if (
    candidate.type !== "LOGOUT" ||
    typeof candidate.eventId !== "string" ||
    typeof candidate.sourceTabId !== "string" ||
    typeof candidate.sentAt !== "number"
  ) {
    return null;
  }
  return {
    type: "LOGOUT",
    eventId: candidate.eventId,
    sourceTabId: candidate.sourceTabId,
    sentAt: candidate.sentAt,
    userId: typeof candidate.userId === "string" ? candidate.userId : null,
  };
}

function broadcastLogoutEvent(userId: string | null): void {
  const message: CrossTabLogoutMessage = {
    type: "LOGOUT",
    eventId: makeEventId(),
    sourceTabId: TAB_ID,
    sentAt: Date.now(),
    userId,
  };
  lastProcessedLogoutEventId = message.eventId;

  // BroadcastChannel delivers instantly to sibling tabs without carrying tokens.
  try {
    broadcastChannel?.postMessage(message);
  } catch {
    // Ignore channel errors (e.g. closed/unavailable in test environments)
  }

  // Write a token-free marker to localStorage for tabs/browsers without BroadcastChannel.
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(AUTH_LOGOUT_STORAGE_KEY, JSON.stringify(message));
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function registerOnClearAuth(cb: AuthClearCallback): () => void {
  clearAuthCallbacks.add(cb);
  return () => {
    clearAuthCallbacks.delete(cb);
  };
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      setAuth: (tokens: AuthTokens) => {
        const previous = get();
        if (!previous.isAuthenticated || previous.user?.id !== tokens.user?.id) {
          sessionStartedAt = Date.now();
        }
        set({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken ?? null,
          user: tokens.user,
          isAuthenticated: true,
        });
      },
      setUser: (user: UserProfile) =>
        set({
          user,
        }),
      setAccessToken: (accessToken: string) =>
        set({
          accessToken,
        }),
      clearAuth: (options) => {
        const prevState = get();
        const shouldBroadcast =
          Boolean(options?.broadcast) && !suppressBroadcast && prevState.isAuthenticated;
        runLocalClearCallbacks();
        sessionStartedAt = 0;
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          isAuthenticated: false,
        });
        if (shouldBroadcast) {
          broadcastLogoutEvent(prevState.user?.id ?? null);
        }
      },
    }),
    {
      name: "nexora_auth",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        // Refresh token is managed via HttpOnly cookie and never persisted to localStorage.
        accessToken: state.accessToken,
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      migrate: (persistedState) => {
        if (!persistedState || typeof persistedState !== "object") {
          return persistedState as AuthState;
        }
        const cleaned = { ...(persistedState as Record<string, unknown>) };
        delete cleaned.refreshToken;
        return cleaned as unknown as AuthState;
      },
      merge: (persistedState, currentState) => {
        if (!persistedState || typeof persistedState !== "object") {
          return currentState;
        }
        const cleaned = { ...(persistedState as Record<string, unknown>) };
        delete cleaned.refreshToken;
        return {
          ...currentState,
          ...cleaned,
          refreshToken: null,
        };
      },
    },
  ),
);

function handleRemoteLogout(raw: unknown): void {
  const msg = parseLogoutMessage(raw);
  if (!msg) return;
  if (msg.sourceTabId === TAB_ID) return;
  if (msg.eventId === lastProcessedLogoutEventId) return;

  const state = useAuthStore.getState();
  if (!state.isAuthenticated) {
    lastProcessedLogoutEventId = msg.eventId;
    return;
  }
  // Ignore stale logout broadcasts older than a newly started login session.
  if (sessionStartedAt > 0 && msg.sentAt < sessionStartedAt) {
    return;
  }
  // If logout targeted a specific userId and this tab signed in as someone else, ignore it.
  if (msg.userId && state.user?.id && msg.userId !== state.user.id) {
    return;
  }

  lastProcessedLogoutEventId = msg.eventId;
  suppressBroadcast = true;
  try {
    useAuthStore.getState().clearAuth();
  } finally {
    suppressBroadcast = false;
  }
}

function initCrossTabAuthSync(): void {
  if (typeof window === "undefined") return;

  if (typeof BroadcastChannel !== "undefined") {
    try {
      broadcastChannel = new BroadcastChannel(AUTH_LOGOUT_CHANNEL);
      broadcastChannel.addEventListener("message", (event: MessageEvent) => {
        handleRemoteLogout(event.data);
      });
    } catch {
      broadcastChannel = null;
    }
  }

  window.addEventListener("storage", (event: StorageEvent) => {
    if (event.key === AUTH_LOGOUT_STORAGE_KEY && event.newValue) {
      handleRemoteLogout(event.newValue);
    }
  });
}

initCrossTabAuthSync();

export const _authSyncTesting = {
  handleRemoteLogout,
  getTabId: () => TAB_ID,
  setSessionStartedAt: (ts: number) => {
    sessionStartedAt = ts;
  },
  resetDedupe: () => {
    lastProcessedLogoutEventId = null;
  },
};
