import { useEffect } from "react";
import { toast } from "sonner";
import { useRealtime } from "@/providers/RealtimeProvider";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import type { AiProposalStatus, AiProposalUpdatedEventPayload } from "@/types/ai";
import type { RealtimeEvent } from "@/types/realtime";

const VALID_STATUSES = new Set<AiProposalStatus>(["PENDING", "APPROVED", "REJECTED", "EXPIRED"]);

function parseProposalUpdatedEvent(event: RealtimeEvent): AiProposalUpdatedEventPayload | null {
  if (event.event !== "AI_PROPOSAL_UPDATED") return null;
  const raw =
    event.data && typeof event.data === "object" && !Array.isArray(event.data)
      ? (event.data as Record<string, unknown>)
      : (event as Record<string, unknown>);
  const boardId = typeof raw.boardId === "string" ? raw.boardId : null;
  const proposalId = typeof raw.proposalId === "string" ? raw.proposalId : null;
  const status = typeof raw.status === "string" ? (raw.status as AiProposalStatus) : null;
  if (!boardId || !proposalId || !status || !VALID_STATUSES.has(status)) {
    return null;
  }
  return { boardId, proposalId, status };
}

export function useAiProposalRealtime(boardId?: string | null) {
  const { client } = useRealtime();
  const handleProposalUpdatedEvent = useAiCopilotStore(
    (state) => state.handleProposalUpdatedEvent
  );

  useEffect(() => {
    if (!client || !boardId) return;
    const unsubscribe = client.onEvent((event) => {
      const payload = parseProposalUpdatedEvent(event);
      if (!payload || payload.boardId !== boardId) return;
      const result = handleProposalUpdatedEvent(payload);
      if (result.shouldNotify && result.message) {
        toast.info(result.message);
      }
    });
    return () => {
      unsubscribe();
    };
  }, [client, boardId, handleProposalUpdatedEvent]);
}
