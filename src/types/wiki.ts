import type { FunctionalRole } from "@/types/board";

export type WikiVisibility = "WORKSPACE" | "BOARD" | "RESTRICTED";
export type WikiIndexStatus = "IDLE" | "QUEUED" | "INDEXING" | "READY" | "FAILED";
export type WikiLinkType = "WIKI_PAGE" | "CARD" | "GITHUB_PR";

export interface WikiPageSummary {
  id: string;
  workspaceId: string;
  boardId: string | null;
  parentId: string | null;
  slug: string;
  title: string;
  visibility: WikiVisibility;
  allowedUserIds: string[];
  allowedFunctionalRoles: FunctionalRole[] | string[];
  isPinned: boolean;
  indexStatus: WikiIndexStatus;
  lastIndexedAt: string | null;
  chunkCount: number;
  isPotentiallyStale?: boolean;
  staleReason?: string | null;
  version: number;
  createdBy: string;
  updatedBy: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WikiOutgoingLink {
  id: string;
  linkType: WikiLinkType;
  targetPageId: string | null;
  targetPage: {
    id: string;
    slug: string;
    title: string;
    boardId: string | null;
  } | null;
  targetCardId: string | null;
  targetCard: {
    id: string;
    cardKey: string;
    title: string;
    boardId: string;
  } | null;
  targetPrUrl: string | null;
}

export interface WikiBacklink {
  id: string;
  sourcePageId: string;
  slug: string;
  title: string;
  boardId: string | null;
}

export interface WikiPageDetail extends WikiPageSummary {
  contentMarkdown: string;
  indexError?: string | null;
  outgoingLinks?: WikiOutgoingLink[];
  backlinks?: WikiBacklink[];
}

export interface WikiBoardSpace {
  boardId: string;
  boardName: string;
  isArchived?: boolean;
  pages: WikiPageSummary[];
}

export interface WikiTreeResponse {
  workspacePages: WikiPageSummary[];
  boardSpaces: WikiBoardSpace[];
  trash?: WikiPageSummary[];
}

export interface WikiPageVersion {
  id: string;
  pageId: string;
  version: number;
  title: string;
  contentMarkdown: string;
  editedBy: string;
  createdAt: string;
  editor?: {
    id: string;
    fullName: string;
    email: string;
    avatarUrl?: string | null;
  };
}

export interface WikiGraphNode {
  id: string;
  type: "WIKI_PAGE" | "CARD" | "GITHUB_PR" | "DOCUMENT";
  label: string;
  slug?: string;
  boardId?: string | null;
  url?: string;
  cardKey?: string;
  isPotentiallyStale?: boolean;
}

export interface WikiGraphEdge {
  id: string;
  source: string;
  target: string;
  linkType: WikiLinkType;
}

export interface WikiGraphResponse {
  nodes: WikiGraphNode[];
  edges: WikiGraphEdge[];
}

export interface WikiSeedResponse {
  created: number;
  existing: number;
  pages: WikiPageSummary[];
}

export interface WikiAsyncJobRef {
  jobId: string;
  status: string;
  pageId?: string;
  indexStatus?: WikiIndexStatus;
}

export interface CreateWikiPageInput {
  title: string;
  slug?: string;
  contentMarkdown?: string;
  boardId?: string | null;
  parentId?: string | null;
  visibility?: WikiVisibility;
  allowedUserIds?: string[];
  allowedFunctionalRoles?: string[];
  isPinned?: boolean;
}

export interface UpdateWikiPageInput {
  version: number;
  title?: string;
  slug?: string;
  contentMarkdown?: string;
  boardId?: string | null;
  parentId?: string | null;
  visibility?: WikiVisibility;
  allowedUserIds?: string[];
  allowedFunctionalRoles?: string[];
  isPinned?: boolean;
}

export interface RollbackWikiPageInput {
  targetVersion: number;
  version?: number;
}

export interface WikiProposalPayload {
  pageId: string;
  workspaceId: string;
  baseVersion: number;
  title?: string;
  previousContentMarkdown: string;
  proposedContentMarkdown: string;
  diffSummary?: string;
  linkedCardKeys?: string[];
  linkedPrUrls?: string[];
  sourceRefs?: Array<{
    type: "card" | "pr";
    ref: string;
    title?: string;
    url?: string | null;
  }>;
}

export interface WikiProposal {
  id: string;
  workspaceId: string | null;
  boardId: string | null;
  actionType: "UPDATE_WIKI_PAGE" | string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  summary: string;
  reason?: string | null;
  payloadJson: WikiProposalPayload;
  createdAt: string;
  decidedAt?: string | null;
}

export interface WikiProposalDecisionResponse {
  proposal: WikiProposal;
  page: WikiPageDetail | null;
}
