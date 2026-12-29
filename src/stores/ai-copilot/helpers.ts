import { ApiError } from "@/apis/client";
import {
  normalizeAiCitation,
  normalizeGitHubReferencesArray,
  normalizeReferencedCard,
} from "@/apis/ai.api";
import type {
  AiAgentStatus,
  AiCitation,
  AiPersistedMessageDto,
  AiProposalSummary,
  ChatMessage,
  ReferencedCard,
} from "@/types/ai";

export function formatAiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "FORBIDDEN":
        return "You do not have permission to use AI Assistant on this board.";
      case "RESOURCE_ARCHIVED":
        return "This board or workspace is archived. AI Assistant is unavailable.";
      case "WORKSPACE_FROZEN":
        return "This workspace is frozen. AI Assistant is temporarily disabled.";
      case "PROMPT_INJECTION_BLOCKED":
        return "Your message was blocked by the security filter. Please rephrase and try again.";
      case "AI_SERVICE_UNREACHABLE":
      case "AI_SERVICE_UNAVAILABLE":
        return "AI service is temporarily unavailable. Please try again in a moment.";
      case "NOT_FOUND":
        return "The requested conversation could not be found.";
      default:
        break;
    }
    if (error.message.trim()) return error.message;
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

export function formatMessageTime(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function mapPersistedMessage(
  dto: AiPersistedMessageDto,
  proposalsForConv: AiProposalSummary[]
): ChatMessage | null {
  if (dto.role !== "USER" && dto.role !== "ASSISTANT") return null;

  const citations: AiCitation[] = [];
  if (Array.isArray(dto.citations)) {
    dto.citations.forEach((raw, idx) => {
      const normalized = normalizeAiCitation(raw, idx);
      if (normalized) citations.push(normalized);
    });
  }

  const referencedCards: ReferencedCard[] = [];
  const toolCallsObj =
    dto.toolCalls && typeof dto.toolCalls === "object" && !Array.isArray(dto.toolCalls)
      ? (dto.toolCalls as Record<string, unknown>)
      : null;
  if (toolCallsObj && Array.isArray(toolCallsObj.referenced_cards)) {
    toolCallsObj.referenced_cards.forEach((raw, idx) => {
      const normalized = normalizeReferencedCard(raw, idx);
      if (normalized) referencedCards.push(normalized);
    });
  }

  const githubReferences = normalizeGitHubReferencesArray(
    dto.githubReferences ?? toolCallsObj?.github_references ?? toolCallsObj?.githubReferences
  );

  const explicitProposalIds = Array.isArray(dto.proposalIds)
    ? dto.proposalIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [];
  const linkedProposalIds =
    explicitProposalIds.length > 0
      ? explicitProposalIds
      : proposalsForConv.filter((p) => p.messageId === dto.id).map((p) => p.id);

  return {
    id: dto.id,
    sender: dto.role === "USER" ? "user" : "assistant",
    text: dto.content,
    timestamp: formatMessageTime(dto.createdAt),
    status: "answered" as AiAgentStatus,
    isStreaming: false,
    isPersisted: true,
    citations,
    referencedCards,
    ...(githubReferences.length > 0 ? { githubReferences } : {}),
    ...(proposalsForConv.length > 0 || linkedProposalIds.length > 0
      ? { proposalIds: linkedProposalIds }
      : {}),
  };
}
