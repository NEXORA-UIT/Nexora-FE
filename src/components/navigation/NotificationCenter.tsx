import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { notificationsApi, type NotificationDto } from "@/apis/notifications.api";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useRealtime } from "@/providers/realtime-hooks";
import type { RealtimeStatus } from "@/types/realtime";
import {
  captureAuthSession,
  isCurrentAuthSession,
  subscribeAuthSessionChange,
  type AuthSessionTicket,
} from "@/utils/auth-session-generation";
import {
  verifyNotificationTarget,
  type NotificationActivationOutcome,
} from "@/utils/notification-target";

type NotificationMutation =
  { kind: "read"; id: string } | { kind: "read-all" } | { kind: "delete"; id: string };
type ActivationFeedback = {
  notification: NotificationDto;
  stage: "mark-read" | "target";
  state: "pending" | "retryable" | "unavailable";
};
type NotificationView = {
  session: AuthSessionTicket;
  isOpen: boolean;
  unreadCount: number;
  notifications: NotificationDto[];
  isLoading: boolean;
  countError: boolean;
  listError: boolean;
  mutationPending: boolean;
  mutationError: string | null;
  feedback: ActivationFeedback | null;
};
function emptyView(session: AuthSessionTicket): NotificationView {
  return {
    session,
    isOpen: false,
    unreadCount: 0,
    notifications: [],
    isLoading: false,
    countError: false,
    listError: false,
    mutationPending: false,
    mutationError: null,
    feedback: null,
  };
}

function relativeTime(value: string) {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function NotificationCenter() {
  const { client, status } = useRealtime();
  const navigate = useNavigate();
  const [view, setView] = React.useState(() => emptyView(captureAuthSession()));
  const control = React.useRef({
    session: captureAuthSession(),
    mounted: false,
    open: false,
    epoch: 0,
    countRequest: 0,
    listRequest: 0,
    sequence: 0,
    intent: 0,
    pendingMutation: null as number | null,
    mutationOperation: 0,
    scheduled: null as number | null,
    countDirty: true,
    listDirty: true,
    countInFlightSession: null as number | null,
    listInFlightSession: null as number | null,
    rows: [] as NotificationDto[],
    read: new Set<string>(),
    activations: new Map<string, number>(),
  }).current;

  const isSession = React.useCallback(
    (ticket: AuthSessionTicket) =>
      control.mounted &&
      control.session.generation === ticket.generation &&
      isCurrentAuthSession(ticket),
    [control]
  );
  const commit = React.useCallback((current: () => boolean, patch: Partial<NotificationView>) => {
    if (current()) setView((previous) => (current() ? { ...previous, ...patch } : previous));
  }, []);
  const scheduleRefreshRef = React.useRef<() => void>(() => undefined);

  const refreshUnreadCount = React.useCallback(async () => {
    const ticket = control.session;
    if (!isSession(ticket) || !ticket.userId) return;
    if (control.pendingMutation !== null || control.countInFlightSession === ticket.generation) {
      control.countDirty = true;
      return;
    }
    const epoch = control.epoch;
    const request = ++control.countRequest;
    control.countDirty = false;
    control.countInFlightSession = ticket.generation;
    const current = () =>
      isSession(ticket) &&
      control.epoch === epoch &&
      control.countRequest === request &&
      control.pendingMutation === null;
    try {
      const count = await notificationsApi.getUnreadCount();
      commit(current, { unreadCount: count, countError: false });
    } catch {
      commit(current, { countError: true });
    } finally {
      if (control.countInFlightSession === ticket.generation) control.countInFlightSession = null;
      if (control.countDirty) scheduleRefreshRef.current();
    }
  }, [commit, control, isSession]);

  const loadNotifications = React.useCallback(async () => {
    const ticket = control.session;
    if (!isSession(ticket) || !ticket.userId || !control.open) return;
    if (control.pendingMutation !== null || control.listInFlightSession === ticket.generation) {
      control.listDirty = true;
      return;
    }
    const epoch = control.epoch;
    const request = ++control.listRequest;
    control.listDirty = false;
    control.listInFlightSession = ticket.generation;
    const current = () =>
      isSession(ticket) &&
      control.epoch === epoch &&
      control.listRequest === request &&
      control.open &&
      control.pendingMutation === null;
    commit(current, { isLoading: true, listError: false });
    try {
      const result = await notificationsApi.list();
      if (!current()) return;
      const rows = result.data.map((row) =>
        control.read.has(row.id) ? { ...row, isRead: true } : row
      );
      control.rows = rows;
      commit(current, { notifications: rows });
    } catch {
      commit(current, { listError: true });
    } finally {
      commit(current, { isLoading: false });
      if (control.listInFlightSession === ticket.generation) control.listInFlightSession = null;
      if (control.listDirty && control.open) scheduleRefreshRef.current();
    }
  }, [commit, control, isSession]);

  const scheduleRefresh = React.useCallback(() => {
    if (control.scheduled !== null || control.pendingMutation !== null) return;
    const ticket = control.session;
    const scheduled = ++control.sequence;
    control.scheduled = scheduled;
    queueMicrotask(() => {
      if (control.scheduled !== scheduled || !isSession(ticket)) return;
      control.scheduled = null;
      if (control.pendingMutation !== null) return;
      if (control.countDirty) void refreshUnreadCount();
      if (control.open && control.listDirty) void loadNotifications();
    });
  }, [control, isSession, loadNotifications, refreshUnreadCount]);
  scheduleRefreshRef.current = scheduleRefresh;

  // Invalidation is synchronous; only the replacement reads are coalesced.
  const invalidate = React.useCallback(() => {
    control.epoch++;
    control.countRequest++;
    control.listRequest++;
    control.countDirty = true;
    control.listDirty = true;
    const ticket = control.session;
    commit(() => isSession(ticket), { isLoading: false });
    scheduleRefresh();
  }, [commit, control, isSession, scheduleRefresh]);

  React.useLayoutEffect(() => {
    control.mounted = true;
    const resetSession = () => {
      control.session = captureAuthSession();
      control.epoch++;
      control.countRequest++;
      control.listRequest++;
      control.intent++;
      control.open = false;
      control.pendingMutation = null;
      control.scheduled = null;
      control.countDirty = true;
      control.listDirty = true;
      control.rows = [];
      control.read.clear();
      control.activations.clear();
      const ticket = control.session;
      if (isSession(ticket))
        setView((previous) => (isSession(ticket) ? emptyView(ticket) : previous));
      if (ticket.userId) scheduleRefresh();
    };
    const unsubscribe = subscribeAuthSessionChange(resetSession);
    resetSession();
    return () => {
      unsubscribe();
      control.mounted = false;
      control.intent++;
      control.epoch++;
      control.scheduled = null;
      control.activations.clear();
    };
  }, [control, isSession, scheduleRefresh]);

  React.useEffect(() => {
    if (!client) return;
    const ticket = view.session;
    const unsubscribe = client.onEvent((event) => {
      if (event.event === "NOTIFICATION_CREATED" && isSession(ticket)) invalidate();
    });
    return unsubscribe;
  }, [client, view.session, invalidate, isSession]);

  const previousRealtimeStatus = React.useRef<RealtimeStatus>(status);
  React.useEffect(() => {
    const becameConnected =
      status === "connected" && previousRealtimeStatus.current !== "connected";
    previousRealtimeStatus.current = status;
    if (becameConnected && isSession(control.session)) invalidate();
  }, [status, control, invalidate, isSession]);

  React.useEffect(() => {
    const ticket = view.session;
    if (!ticket.userId || status === "connected" || !isSession(ticket)) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const stop = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };
    const schedule = () => {
      if (disposed || document.visibilityState !== "visible" || !isSession(ticket)) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (disposed || document.visibilityState !== "visible" || !isSession(ticket)) return;
        invalidate();
        schedule();
      }, 30_000);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        stop();
        return;
      }
      if (!disposed && isSession(ticket)) {
        stop();
        invalidate();
        schedule();
      }
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [status, view.session, invalidate, isSession]);

  const openPanel = (open: boolean) => {
    const ticket = view.session;
    if (!isSession(ticket)) return;
    control.open = open;
    control.listRequest++;
    control.listDirty = true;
    commit(() => isSession(ticket), { isOpen: open, isLoading: false });
    if (open) scheduleRefresh();
  };

  const runNotificationMutation = React.useCallback(
    async (
      action: NotificationMutation
    ): Promise<"succeeded" | "failed" | "busy" | "cancelled"> => {
      const ticket = view.session;
      if (!isSession(ticket) || !ticket.userId) return "cancelled";
      if (control.pendingMutation !== null) return "busy";
      const operation = ++control.sequence;
      control.pendingMutation = operation;
      control.mutationOperation = operation;
      if (action.kind !== "read") {
        control.intent++;
        control.activations.clear();
      }
      const current = () => isSession(ticket) && control.mutationOperation === operation;
      // The ref barrier precedes PATCH/DELETE and every possible old completion.
      invalidate();
      commit(current, {
        mutationPending: true,
        mutationError: null,
        ...(action.kind !== "read" ? { feedback: null } : {}),
      });
      try {
        if (action.kind === "read") await notificationsApi.markRead(action.id);
        else if (action.kind === "read-all") await notificationsApi.markAllRead();
        else await notificationsApi.remove(action.id);
        if (!current()) return "cancelled";
        if (action.kind === "read") control.read.add(action.id);
        if (action.kind === "read-all") control.rows.forEach((row) => control.read.add(row.id));
        control.rows =
          action.kind === "delete"
            ? control.rows.filter((row) => row.id !== action.id)
            : control.rows.map((row) =>
                control.read.has(row.id) ? { ...row, isRead: true } : row
              );
        commit(current, { notifications: control.rows });
        return "succeeded";
      } catch {
        if (!current()) return "cancelled";
        if (action.kind !== "read")
          commit(current, {
            mutationError:
              action.kind === "delete"
                ? "Unable to delete this notification. Try again."
                : "Unable to mark notifications as read. Try again.",
          });
        return "failed";
      } finally {
        // Old-session finally must never release the new session's barrier.
        if (current() && control.pendingMutation === operation) {
          control.pendingMutation = null;
          commit(current, { mutationPending: false });
          invalidate();
        }
      }
    },
    [commit, control, invalidate, isSession, view.session]
  );

  const activateNotification = React.useCallback(
    async (
      notification: NotificationDto,
      retryTargetOnly = false
    ): Promise<NotificationActivationOutcome> => {
      const ticket = view.session;
      if (
        !isSession(ticket) ||
        !ticket.userId ||
        control.pendingMutation !== null ||
        control.activations.get(notification.id) === control.intent
      )
        return { kind: "cancelled" };
      const intent = ++control.intent;
      control.activations.set(notification.id, intent);
      const current = () => isSession(ticket) && control.intent === intent;
      try {
        if (notification.isRead) control.read.add(notification.id);
        const needsRead = !control.read.has(notification.id);
        // A target-only retry is valid only with a confirmed read receipt.
        if (retryTargetOnly && needsRead) return { kind: "cancelled" };
        commit(current, {
          feedback: { notification, stage: needsRead ? "mark-read" : "target", state: "pending" },
        });
        if (needsRead) {
          const outcome = await runNotificationMutation({ kind: "read", id: notification.id });
          if (!current() || outcome === "cancelled" || outcome === "busy")
            return { kind: "cancelled" };
          if (outcome === "failed") {
            commit(current, { feedback: { notification, stage: "mark-read", state: "retryable" } });
            return { kind: "retryable", stage: "mark-read" };
          }
        }
        if (!current()) return { kind: "cancelled" };
        commit(current, { feedback: { notification, stage: "target", state: "pending" } });
        const target = await verifyNotificationTarget(notification, { isCurrent: current });
        if (!current() || target.kind === "cancelled") return { kind: "cancelled" };
        if (target.kind === "unavailable") {
          commit(current, { feedback: { notification, stage: "target", state: "unavailable" } });
          return { kind: "unavailable" };
        }
        if (target.kind === "retryable") {
          commit(current, { feedback: { notification, stage: "target", state: "retryable" } });
          return { kind: "retryable", stage: "target" };
        }
        commit(current, { feedback: null });
        if (target.kind === "none") return { kind: "no-target" };
        const path = `/boards/${encodeURIComponent(target.boardId)}${target.cardId === null ? "" : `?cardId=${encodeURIComponent(target.cardId)}`}`;
        if (!current()) return { kind: "cancelled" };
        navigate(path);
        return { kind: "navigated", path };
      } finally {
        if (isSession(ticket) && control.activations.get(notification.id) === intent)
          control.activations.delete(notification.id);
      }
    },
    [commit, control, isSession, navigate, runNotificationMutation, view.session]
  );

  const { isOpen, unreadCount, notifications, isLoading, feedback, mutationPending } = view;

  return (
    <DropdownMenu open={isOpen} onOpenChange={openPanel}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="md"
          aria-label="Notifications"
          className="relative h-9 w-9 shrink-0 rounded-lg p-0 text-neutral-600 hover:bg-neutral-100 after:absolute after:-inset-0.5 after:content-['']"
        >
          <Bell className="h-4 w-4 shrink-0" />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-rose-600 px-1 text-[10px] font-semibold leading-4 text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">Notifications</h2>
            <p className="text-xs text-neutral-500">{unreadCount} unread</p>
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={mutationPending}
              onClick={() => void runNotificationMutation({ kind: "read-all" })}
            >
              <CheckCheck className="mr-1.5 h-3.5 w-3.5" /> Mark all read
            </Button>
          )}
        </div>
        <DropdownMenuSeparator className="my-0" />
        {view.countError && (
          <div role="status" className="px-4 py-2 text-xs text-neutral-600">
            Unread count is temporarily unavailable.
            <DropdownMenuItem
              asChild
              onSelect={(event) => {
                event.preventDefault();
                if (!isSession(view.session)) return;
                control.countRequest++;
                control.countDirty = true;
                scheduleRefresh();
              }}
            >
              <Button type="button" size="sm" variant="ghost">
                Retry count
              </Button>
            </DropdownMenuItem>
          </div>
        )}
        {view.listError && (
          <div role="alert" className="px-4 py-2 text-xs text-neutral-600">
            Unable to load notifications. Try again shortly.
            <DropdownMenuItem
              asChild
              onSelect={(event) => {
                event.preventDefault();
                if (!isSession(view.session)) return;
                control.listRequest++;
                control.listDirty = true;
                scheduleRefresh();
              }}
            >
              <Button type="button" size="sm" variant="ghost">
                Retry notifications
              </Button>
            </DropdownMenuItem>
          </div>
        )}
        {view.mutationError && (
          <p role="alert" className="px-4 py-2 text-xs text-neutral-600">
            {view.mutationError}
          </p>
        )}
        {feedback && (
          <div role="status" aria-live="polite" className="px-4 py-2 text-xs text-neutral-600">
            {feedback.state === "pending"
              ? feedback.stage === "mark-read"
                ? "Marking notification as read…"
                : "Verifying notification…"
              : feedback.state === "unavailable"
                ? "This notification’s content has been deleted or is no longer available."
                : feedback.stage === "mark-read"
                  ? "Unable to mark this notification as read. Try again."
                  : "Unable to verify this notification right now. Try again."}
            {feedback.state === "retryable" && (
              <DropdownMenuItem
                asChild
                disabled={mutationPending}
                onSelect={(event) => {
                  event.preventDefault();
                  void activateNotification(feedback.notification, feedback.stage === "target");
                }}
              >
                <Button type="button" size="sm" variant="ghost" disabled={mutationPending}>
                  {feedback.stage === "target" ? "Retry verification" : "Retry mark as read"}
                </Button>
              </DropdownMenuItem>
            )}
          </div>
        )}
        <div className="max-h-[min(24rem,65vh)] divide-y divide-neutral-100 overflow-y-auto px-1 pb-2">
          {isLoading && notifications.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-neutral-500">Loading notifications…</p>
          ) : notifications.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-neutral-500">You’re all caught up.</p>
          ) : (
            notifications.map((notification) => (
              <div
                key={notification.id}
                className={`group relative rounded-md transition-colors ${notification.isRead ? "hover:bg-neutral-50" : "bg-primary-50/40 hover:bg-primary-50/70"}`}
              >
                <DropdownMenuItem
                  disabled={
                    mutationPending ||
                    (feedback?.state === "pending" && feedback.notification.id === notification.id)
                  }
                  onSelect={(event) => {
                    event.preventDefault();
                    void activateNotification(notification);
                  }}
                  className="w-full min-w-0 items-start gap-2.5 whitespace-normal px-3 py-2.5 pr-9 focus:bg-transparent"
                >
                  <span
                    className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${notification.isRead ? "bg-transparent" : "bg-primary-600"}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[13px] leading-snug ${notification.isRead ? "text-neutral-600" : "font-medium text-neutral-900"}`}>
                      {notification.message}
                    </span>
                    <span className="mt-1 block text-[11px] tabular-nums text-neutral-400">
                      {relativeTime(notification.createdAt)}
                    </span>
                  </span>
                </DropdownMenuItem>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete notification: ${notification.message}`}
                  disabled={mutationPending}
                  className="absolute right-1.5 top-1.5 h-7 w-7 shrink-0 p-0 text-neutral-400 opacity-0 hover:bg-neutral-100 hover:text-error-600 focus:opacity-100 group-hover:opacity-100"
                  onClick={() =>
                    void runNotificationMutation({ kind: "delete", id: notification.id })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
