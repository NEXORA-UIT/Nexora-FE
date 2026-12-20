import { registerOnClearAuth, useAuthStore } from "@/stores/auth.store";

export type AuthSessionTicket = Readonly<{ generation: number; userId: string | null }>;
function authenticatedUserId() {
  const state = useAuthStore.getState();
  return state.isAuthenticated ? (state.user?.id ?? null) : null;
}

let ticket: AuthSessionTicket = { generation: 0, userId: authenticatedUserId() };
const listeners = new Set<() => void>();

function advance(userId: string | null) {
  ticket = { generation: ticket.generation + 1, userId };
  listeners.forEach((listener) => listener());
}

// clearAuth callbacks run before the store resets. Invalidate synchronously,
// even when React batches logout and a login with the same user ID.
registerOnClearAuth(() => advance(null));
useAuthStore.subscribe(() => {
  const userId = authenticatedUserId();
  if (userId !== ticket.userId) advance(userId);
});

export function captureAuthSession(): AuthSessionTicket {
  return ticket;
}

export function isCurrentAuthSession(value: AuthSessionTicket): boolean {
  return value.generation === ticket.generation && value.userId === ticket.userId;
}

export function subscribeAuthSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
