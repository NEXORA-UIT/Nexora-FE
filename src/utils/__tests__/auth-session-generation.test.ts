import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore, registerOnClearAuth } from "@/stores/auth.store";
import type { UserProfile } from "@/types";
import {
  captureAuthSession,
  isCurrentAuthSession,
  subscribeAuthSessionChange,
} from "../auth-session-generation";

function login(id = "u1") {
  useAuthStore.getState().setAuth({
    accessToken: "fixture-access",
    refreshToken: "fixture-refresh",
    expiresIn: 3600,
    user: { id } as UserProfile,
  });
}
describe("auth session generation", () => {
  beforeEach(() => {
    useAuthStore.getState().clearAuth();
    login();
  });
  it("same_user_relogin_invalidates_pending_work", () => {
    const ticket = captureAuthSession();
    useAuthStore.getState().clearAuth();
    login();
    expect(isCurrentAuthSession(ticket)).toBe(false);
    expect(captureAuthSession().userId).toBe("u1");
  });
  it("same_user_token_refresh_preserves_ticket", () => {
    const ticket = captureAuthSession();
    login();
    useAuthStore.getState().setAccessToken("fixture-rotated");
    expect(isCurrentAuthSession(ticket)).toBe(true);
    expect(captureAuthSession()).toBe(ticket);
  });
  it("invalidates account and authenticated identity changes", () => {
    const ticket = captureAuthSession();
    login("u2");
    expect(isCurrentAuthSession(ticket)).toBe(false);
    const next = captureAuthSession();
    useAuthStore.setState({ isAuthenticated: false });
    expect(isCurrentAuthSession(next)).toBe(false);
  });
  it("publishes clear before other cleanup callbacks and unsubscribes", () => {
    const ticket = captureAuthSession();
    const listener = vi.fn();
    const off = subscribeAuthSessionChange(listener);
    const observations: boolean[] = [];
    const offClear = registerOnClearAuth(() => observations.push(isCurrentAuthSession(ticket)));
    useAuthStore.getState().clearAuth();
    expect(listener).toHaveBeenCalled();
    expect(observations).toEqual([false]);
    off();
    offClear();
    listener.mockClear();
    login();
    expect(listener).not.toHaveBeenCalled();
  });
});
