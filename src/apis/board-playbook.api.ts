import { apiClient } from "@/apis/client";

export type PlaybookTemplate = "SOFTWARE_SCRUM" | "BACKEND_API" | "PRODUCT_LAUNCH" | "CUSTOM";

export type FunctionalRole =
  | "PM"
  | "BA"
  | "BE_DEV"
  | "FE_DEV"
  | "QA_TESTER"
  | "DEVOPS"
  | "DESIGNER";

export const FUNCTIONAL_ROLE_OPTIONS: Array<{ value: FunctionalRole; label: string }> = [
  { value: "PM", label: "PM" },
  { value: "BA", label: "BA" },
  { value: "BE_DEV", label: "BE Dev" },
  { value: "FE_DEV", label: "FE Dev" },
  { value: "QA_TESTER", label: "QA Tester" },
  { value: "DEVOPS", label: "DevOps" },
  { value: "DESIGNER", label: "Designer" },
];

export interface PlaybookPreset {
  label: string;
  description: string;
  markdown: string;
}

export interface BoardPlaybookResponse {
  boardId: string;
  playbookTemplate: PlaybookTemplate | null;
  playbookMarkdown: string | null;
  presets: Record<Exclude<PlaybookTemplate, "CUSTOM">, PlaybookPreset>;
}

export interface SrsProposal {
  id: string;
  actionType: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  summary: string;
  suggestedRole?: FunctionalRole | null;
  suggestedAssigneeName?: string | null;
  targetListName?: string;
  payloadJson: {
    listId?: string;
    title: string;
    description?: string;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    suggestedAssigneeIds?: string[];
    assigneeIds?: string[];
  };
}

export interface SrsPlanResponse {
  conversationId: string;
  playbookTemplate: PlaybookTemplate | null;
  targetList: { id: string; name: string };
  proposals: SrsProposal[];
}

export const boardPlaybookApi = {
  getPlaybook: async (boardId: string): Promise<BoardPlaybookResponse> => {
    const res = await apiClient.get<{ success: true; data: BoardPlaybookResponse }>(
      `/boards/${boardId}/playbook`
    );
    return res.data.data;
  },

  updatePlaybook: async (
    boardId: string,
    payload: { playbookTemplate?: PlaybookTemplate | null; playbookMarkdown?: string | null }
  ): Promise<BoardPlaybookResponse> => {
    const res = await apiClient.put<{ success: true; data: BoardPlaybookResponse }>(
      `/boards/${boardId}/playbook`,
      payload
    );
    return res.data.data;
  },

  updateMemberProfile: async (
    boardId: string,
    userId: string,
    payload: { functionalRole?: FunctionalRole | null; skills?: string[] }
  ) => {
    const res = await apiClient.patch<{ success: true; data: unknown }>(
      `/boards/${boardId}/members/${userId}/profile`,
      payload
    );
    return res.data.data;
  },

  generateSrsPlan: async (
    boardId: string,
    payload: { documentId?: string; srsText?: string; goal?: string; targetListId?: string }
  ): Promise<SrsPlanResponse> => {
    const res = await apiClient.post<{ success: true; data: SrsPlanResponse }>(
      `/boards/${boardId}/ai/srs-plan`,
      payload
    );
    return res.data.data;
  },

  decideProposal: async (
    boardId: string,
    proposalId: string,
    decision: "APPROVE" | "REJECT"
  ) => {
    const res = await apiClient.post<{ success: true; data: unknown }>(
      `/boards/${boardId}/ai/proposals/${proposalId}/decide`,
      { decision }
    );
    return res.data.data;
  },
};
