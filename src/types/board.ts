export type BoardStatus = "active" | "archived";

export type BoardBackgroundPreset = "aurora" | "coast" | "meadow" | "dusk";

export type FunctionalRole =
  | "PM"
  | "BA"
  | "BE_DEV"
  | "FE_DEV"
  | "QA_TESTER"
  | "DEVOPS"
  | "DESIGNER";

export interface BoardMember {
  id: string;
  name: string;
  initials: string;
  avatarUrl?: string;
  role?: string;
  functionalRole?: FunctionalRole | null;
  specialty?: string | null;
  skills?: string[];
  maxActiveCards?: number;
  githubUsername?: string | null;
}

export interface Board {
  id: string;
  workspaceId: string;
  name: string;
  /** @deprecated Canonical field is `name`. Retained for compatibility with useBoardDetail until Phase 3. */
  title: string;
  description?: string | null;
  status: BoardStatus;
  openTasksCount?: number;
  completedPercent?: number;
  members?: BoardMember[];
  maxVisibleAvatars?: number;
  coverColor?: string | null;
  coverUrl?: string | null;
  backgroundUrl?: string | null;
  backgroundPreset?: BoardBackgroundPreset | null;
  updatedAt: string;
  createdAt: string;
}

export type BoardFilterTab = "all" | "active" | "archived";

export type BoardSortOption =
  | "recently_updated"
  | "name_asc"
  | "progress_desc"
  | "tasks_desc";

export interface CreateBoardInput {
  name?: string;
  /** @deprecated Canonical field is `name`. Retained for compatibility. */
  title?: string;
  description?: string;
  workspaceId: string;
  coverColor?: string;
  /** Omitted uses server defaults. An explicit empty array creates a blank board. */
  templateColumns?: Array<{ name: string; category: "TODO" | "IN_PROGRESS" | "DONE" }>;
}

export interface BoardToolbarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  activeFilter: BoardFilterTab;
  onFilterChange: (filter: BoardFilterTab) => void;
  sortBy: BoardSortOption;
  onSortChange: (sort: BoardSortOption) => void;
  counts: {
    all: number;
    active: number;
    archived: number;
  };
}

export interface BoardCardProps {
  board: Board;
  onArchive?: (id: string) => void;
  onDelete?: (id: string) => void;
  onClick?: (board: Board) => void;
}

export interface ArchivedBoardCardProps {
  board: Board;
  onRestore: (id: string) => void;
  onDelete?: (id: string) => void;
  onClick?: (board: Board) => void;
}

export interface BoardActionMenuProps {
  board: Board;
  onOpen?: (board: Board) => void;
  onArchive?: (id: string) => void;
  onRestore?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export interface CreateBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: CreateBoardInput) => Promise<void> | void;
  workspaceId: string;
  isSubmitting?: boolean;
}

export interface EditBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: { name: string; description: string | null }) => Promise<void> | void;
  initialName: string;
  initialDescription?: string | null;
  initialCoverColor?: string | null;
  initialCoverUrl?: string | null;
  onUploadCover?: (file: File) => Promise<string | null | void>;
  onDeleteCover?: () => Promise<void>;
  isCoverDisabled?: boolean;
  coverDisabledReason?: string;
  isSubmitting?: boolean;
}

export interface ConfirmDeleteBoardDialogProps {
  board: Board | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (boardId: string, confirmationName: string) => Promise<void> | void;
  isDeleting?: boolean;
}

