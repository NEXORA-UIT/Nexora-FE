export type { CreateDependencyRequest } from "../planning";
export type { PaginatedActivitiesResult } from "../task";

export type BackendCardPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface CardTaskProgressDto {
  total: number;
  completed: number;
  percent: number;
}

export interface CardDto {
  id: string;
  boardId: string;
  listId: string;
  cardKey: string;
  title: string;
  description: string | null;
  startDate: string | null;
  dueDate: string | null;
  priority: BackendCardPriority;
  position: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  statusGroup: "TODO" | "IN_PROGRESS" | "DONE";
  taskProgress: CardTaskProgressDto;
  assigneeIds?: string[];
  labels?: BoardLabelDto[];
  commentsCount?: number;
  attachmentsCount?: number;
}

export interface ListCardsQuery {
  includeArchived?: boolean;
  q?: string;
  statusGroup?: "TODO" | "IN_PROGRESS" | "DONE";
  assigneeId?: string | string[];
  labelId?: string | string[];
  isOverdue?: boolean;
}

export interface CreateCardRequest {
  title: string;
  description?: string | null;
  priority?: BackendCardPriority;
  startDate?: string | null;
  dueDate?: string | null;
}

export interface UpdateCardRequest {
  title?: string;
  description?: string | null;
  priority?: BackendCardPriority;
  startDate?: string | null;
  dueDate?: string | null;
  updatedAt: string;
}

export interface MoveCardRequest {
  targetListId: string;
  /** Zero-based insertion index; response CardDto.position is a storage ordering value. */
  position: number;
  updatedAt: string;
}

export type BulkCardActionType = "MOVE" | "PRIORITY" | "ASSIGN" | "UNASSIGN" | "ARCHIVE";

export interface BulkCardItemInput {
  cardId: string;
  updatedAt: string;
}

export type BulkUpdateCardsRequest =
  | { action: "MOVE"; targetListId: string; items: BulkCardItemInput[] }
  | { action: "PRIORITY"; priority: BackendCardPriority; items: BulkCardItemInput[] }
  | { action: "ASSIGN"; userId: string; items: BulkCardItemInput[] }
  | { action: "UNASSIGN"; userId: string; items: BulkCardItemInput[] }
  | { action: "ARCHIVE"; items: BulkCardItemInput[] };

export interface BulkCardSucceededItemDto {
  cardId: string;
  updatedAt: string;
  skipped?: boolean;
}

export interface BulkCardFailedItemDto {
  cardId: string;
  code: string;
  message: string;
}

export interface BulkUpdateCardsResponse {
  action: BulkCardActionType;
  succeeded: BulkCardSucceededItemDto[];
  failed: BulkCardFailedItemDto[];
}

export interface TaskDto {
  id: string;
  cardId: string;
  title: string;
  isCompleted: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskRequest {
  title: string;
}

export interface UpdateTaskRequest {
  title?: string;
  isCompleted?: boolean;
}

export interface CardAssignmentUserDto {
  id: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
}

export interface CardAssignmentDto {
  id: string;
  cardId: string;
  userId: string;
  assignedAt: string;
  user?: CardAssignmentUserDto;
}

export interface AssignCardMemberRequest {
  userId: string;
}

export interface BoardLabelDto {
  id: string;
  boardId: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface CardLabelDto {
  cardId: string;
  labelId: string;
  createdAt: string;
  label: BoardLabelDto;
}

export interface LinkCardLabelRequest {
  labelId: string;
}

export interface CommentDto {
  id: string;
  cardId: string;
  userId: string;
  content: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export type CardCommentDto = CommentDto;

export interface CreateCommentRequest {
  content: string;
}

export interface UpdateCommentRequest {
  content: string;
}

export interface AttachmentDto {
  id: string;
  cardId: string;
  userId: string;
  fileName: string;
  fileSize: number;
  mimeType: string | null;
  createdAt: string;
}

export interface CardPrerequisiteDto {
  id: string; // The prerequisite card ID
  cardKey: string;
  title: string;
  list: {
    id: string;
    name: string;
    statusGroup: "TODO" | "IN_PROGRESS" | "DONE";
  };
  dependencyId: string; // The CardDependency ID
  createdAt: string;
}

export interface CardDependenciesResponseDto {
  prerequisites: CardPrerequisiteDto[];
}

export interface CardDependencyRecordDto {
  id: string;
  cardId: string;
  dependsOnCardId: string;
  createdAt: string;
}

export interface ActivityLogDto {
  id: string;
  boardId: string;
  cardId: string | null;
  actorId: string;
  actor?: { id: string; fullName: string; avatarUrl: string | null };
  action: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

export interface PaginatedActivityResponseDto {
  data: ActivityLogDto[];
  nextCursor: string | null;
}

export interface GetCardActivityQuery {
  limit?: number;
  cursor?: string;
}
