import * as React from "react";
import { AlertCircle, Circle, Wifi } from "lucide-react";
import type { RealtimeStatus } from "@/types/realtime";

export interface BoardRealtimeStatusProps {
  status: RealtimeStatus;
  isJoined: boolean;
  refreshError: string | null;
}

export const BoardRealtimeStatus: React.FC<BoardRealtimeStatusProps> = ({
  status,
  isJoined,
  refreshError,
}) => {
  const live = status === "connected" && isJoined;
  const connectionMessage =
    status === "auth-required"
      ? "Live updates require a valid session."
      : live
        ? "Live updates connected."
        : status === "idle"
          ? "Live updates unavailable."
          : "Reconnecting live updates. Save actions remain available.";

  if (live && !refreshError) {
    return (
      <div
        className="flex items-center justify-end gap-1.5 px-1 text-[11px] font-medium text-neutral-500"
        role="status"
        aria-live="polite"
        title="Live updates connected"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        <span>Live<span className="sr-only"> updates connected</span></span>
      </div>
    );
  }

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-neutral-600"
      role="status"
      aria-live="polite"
    >
      {live ? (
        <Wifi className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
      ) : (
        <Circle
          className="h-2.5 w-2.5 animate-pulse fill-amber-500 text-amber-500"
          aria-hidden="true"
        />
      )}
      <span>{connectionMessage}</span>
      {refreshError && (
        <span className="inline-flex items-center gap-1 text-amber-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Board refresh failed. Showing the last loaded data.
        </span>
      )}
    </div>
  );
};
