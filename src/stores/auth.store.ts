import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { AuthState, AuthTokens, UserProfile } from "@/types";

type AuthClearCallback = () => void;
const clearAuthCallbacks = new Set<AuthClearCallback>();

export function registerOnClearAuth(cb: AuthClearCallback): () => void {
  clearAuthCallbacks.add(cb);
  return () => {
    clearAuthCallbacks.delete(cb);
  };
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      setAuth: (tokens: AuthTokens) =>
        set({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken ?? null,
          user: tokens.user,
          isAuthenticated: true,
        }),
      setUser: (user: UserProfile) =>
        set({
          user,
        }),
      setAccessToken: (accessToken: string) =>
        set({
          accessToken,
        }),
      clearAuth: () => {
        clearAuthCallbacks.forEach((cb) => {
          try {
            cb();
          } catch {
            // Ignore error in cleanup callback
          }
        });
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          isAuthenticated: false,
        });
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
