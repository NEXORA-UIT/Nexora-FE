import * as React from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { AlertCircle, BookOpen, Check, Loader2, Sparkles, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  boardPlaybookApi,
  type PlaybookPreset,
  type PlaybookTemplate,
  type SrsProposal,
} from "@/apis/board-playbook.api";
import { ApiError } from "@/apis/client";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { getUserFacingApiError } from "@/utils/api-error-message";

interface BoardPlaybookModalProps {
  boardId: string;
  boardName: string;
  isOpen: boolean;
  canManageBoard: boolean;
  onClose: () => void;
  onBoardUpdated?: () => void;
}

const PRESET_KEYS: Array<Exclude<PlaybookTemplate, "CUSTOM">> = [
  "SOFTWARE_SCRUM",
  "BACKEND_API",
  "PRODUCT_LAUNCH",
];

export const BoardPlaybookModal: React.FC<BoardPlaybookModalProps> = ({
  boardId,
  boardName,
  isOpen,
  canManageBoard,
  onClose,
  onBoardUpdated,
}) => {
  const [isLoading, setIsLoading] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [template, setTemplate] = React.useState<PlaybookTemplate>("SOFTWARE_SCRUM");
  const [markdown, setMarkdown] = React.useState("");
  const [presets, setPresets] = React.useState<
    Record<Exclude<PlaybookTemplate, "CUSTOM">, PlaybookPreset> | null
  >(null);

  const [srsText, setSrsText] = React.useState("");
  const [goal, setGoal] = React.useState("");
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [srsError, setSrsError] = React.useState<string | null>(null);
  const [proposals, setProposals] = React.useState<SrsProposal[]>([]);
  const [proposalsSnapshot, setProposalsSnapshot] = React.useState<{
    boardId: string;
    srsText: string;
    goal: string;
  } | null>(null);
  const srsRequestSeqRef = React.useRef(0);
  const prevBoardIdRef = React.useRef(boardId);

  const decideProposal = useAiCopilotStore((state) => state.decideProposal);
  const decidingProposalIds = useAiCopilotStore((state) => state.decidingProposalIds);
  const loadPendingProposals = useAiCopilotStore((state) => state.loadPendingProposals);
  const setActiveBoardId = useAiCopilotStore((state) => state.setActiveBoardId);

  React.useEffect(() => {
    if (!isOpen) return;
    setSrsError(null);
    if (prevBoardIdRef.current !== boardId) {
      prevBoardIdRef.current = boardId;
      srsRequestSeqRef.current += 1;
      setProposals([]);
      setProposalsSnapshot(null);
      setIsGenerating(false);
    }
    if (useAiCopilotStore.getState().activeBoardId !== boardId) {
      setActiveBoardId(boardId);
    }
    let active = true;
    setIsLoading(true);
    boardPlaybookApi
      .getPlaybook(boardId)
      .then((data) => {
        if (!active) return;
        setPresets(data.presets);
        setTemplate(data.playbookTemplate ?? "SOFTWARE_SCRUM");
        setMarkdown(data.playbookMarkdown ?? data.presets.SOFTWARE_SCRUM.markdown);
      })
      .catch((err) => {
        if (!active) return;
        toast.error(getUserFacingApiError(err, "Failed to load Board Playbook."));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
      srsRequestSeqRef.current += 1;
    };
  }, [boardId, isOpen, setActiveBoardId]);

  const handleSelectPreset = (key: Exclude<PlaybookTemplate, "CUSTOM">) => {
    setTemplate(key);
    if (presets?.[key]) {
      setMarkdown(presets[key].markdown);
    }
  };

  const handleSavePlaybook = async () => {
    setIsSaving(true);
    try {
      await boardPlaybookApi.updatePlaybook(boardId, {
        playbookTemplate: template,
        playbookMarkdown: markdown,
      });
      toast.success("BOARD_PLAYBOOK.md saved.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Failed to save Board Playbook."));
    } finally {
      setIsSaving(false);
    }
  };

  const proposalsMatchCurrentInput =
    proposalsSnapshot !== null &&
    proposalsSnapshot.boardId === boardId &&
    proposalsSnapshot.srsText === srsText.trim() &&
    proposalsSnapshot.goal === goal.trim();

  const canDecideDisplayedProposals =
    canManageBoard && !isGenerating && srsError === null && proposalsMatchCurrentInput;

  const handleGeneratePlan = async () => {
    const trimmedSrs = srsText.trim();
    const trimmedGoal = goal.trim();
    if (!trimmedSrs) {
      toast.error("Please paste SRS requirements first.");
      return;
    }
    const requestId = ++srsRequestSeqRef.current;
    setIsGenerating(true);
    setSrsError(null);
    setProposals([]);
    setProposalsSnapshot(null);
    try {
      const result = await boardPlaybookApi.generateSrsPlan(boardId, {
        srsText: trimmedSrs,
        goal: trimmedGoal || undefined,
      });
      if (requestId !== srsRequestSeqRef.current) return;
      setProposals(result.proposals);
      setProposalsSnapshot({
        boardId,
        srsText: trimmedSrs,
        goal: trimmedGoal,
      });
      void loadPendingProposals(boardId);
      toast.success(`Generated ${result.proposals.length} pending HITL proposal(s).`);
    } catch (err) {
      if (requestId !== srsRequestSeqRef.current) return;
      const isTimeout =
        err instanceof ApiError &&
        (err.code === "REQUEST_TIMEOUT" || err.status === 408);
      if (isTimeout) {
        // Server may still finish saving proposals after a client timeout; refresh
        // pending proposals so users can inspect before retrying.
        void loadPendingProposals(boardId);
      }
      const message = isTimeout
        ? "Request timed out before finishing. The server may still have created proposals — check Board Proposals before retrying to avoid duplicates."
        : getUserFacingApiError(err, "Failed to generate SRS sprint plan.");
      setSrsError(message);
      toast.error(message);
    } finally {
      if (requestId === srsRequestSeqRef.current) {
        setIsGenerating(false);
      }
    }
  };

  const handleDecide = async (proposalId: string, decision: "APPROVE" | "REJECT") => {
    if (!canDecideDisplayedProposals) return;
    if (useAiCopilotStore.getState().activeBoardId !== boardId) {
      setActiveBoardId(boardId);
    }
    const outcome = await decideProposal(boardId, proposalId, decision);
    if (outcome.ok && outcome.response) {
      const nextStatus = outcome.response.proposal.status;
      setProposals((prev) =>
        prev.map((p) => (p.id === proposalId ? { ...p, status: nextStatus } : p))
      );
      if (outcome.response.idempotentReplay) {
        toast.info(
          decision === "APPROVE"
            ? "Proposal was already approved."
            : "Proposal was already rejected."
        );
      } else if (decision === "APPROVE") {
        toast.success("Proposal approved — card created on board.");
        onBoardUpdated?.();
      } else {
        toast.success("Proposal rejected.");
      }
      return;
    }

    if (outcome.error) {
      if (outcome.error.kind === "PROPOSAL_EXPIRED") {
        setProposals((prev) =>
          prev.map((p) => (p.id === proposalId ? { ...p, status: "EXPIRED" } : p))
        );
      }
      toast.error(outcome.error.message);
    }
  };

  return (
    <DialogRoot
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="lg" aria-labelledby="board-playbook-title">
        <DialogHeader className="border-b pb-3">
          <div className="min-w-0 flex-1">
            <DialogTitle id="board-playbook-title" className="text-[15px] font-medium tracking-tight text-neutral-900">
              Playbook &amp; SRS AI Planner
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-neutral-500">
              {boardName} — Configure AI rules and generate Human-in-the-Loop sprint proposals.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close playbook modal"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
            >
              <X className="h-4 w-4" />
            </button>
          </DialogClose>
        </DialogHeader>

        <DialogBody className="flex min-h-0 flex-1 flex-col overflow-hidden pt-3">
          <Tabs.Root defaultValue="playbook" className="flex min-h-0 flex-1 flex-col">
            <Tabs.List className="mb-4 inline-flex shrink-0 self-start rounded-xl bg-neutral-100 p-1">
              <Tabs.Trigger
                value="playbook"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-600 data-[state=active]:bg-white data-[state=active]:text-neutral-900 data-[state=active]:shadow-sm"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Board Playbook
              </Tabs.Trigger>
              <Tabs.Trigger
                value="srs"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-600 data-[state=active]:bg-white data-[state=active]:text-neutral-900 data-[state=active]:shadow-sm"
              >
                <Sparkles className="h-3.5 w-3.5" />
                SRS-to-Board HITL
              </Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="playbook" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              {isLoading ? (
                <div className="flex items-center justify-center py-12 text-xs text-neutral-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading playbook…
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {PRESET_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        disabled={!canManageBoard}
                        onClick={() => handleSelectPreset(key)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          template === key
                            ? "border-primary-600 bg-primary-50 text-primary-700"
                            : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        {presets?.[key]?.label ?? key}
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={markdown}
                    onChange={(e) => {
                      setMarkdown(e.target.value);
                      setTemplate("CUSTOM");
                    }}
                    readOnly={!canManageBoard}
                    rows={14}
                    className="w-full rounded-xl border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs leading-relaxed text-neutral-800 focus:border-primary-500 focus:bg-white focus:outline-none"
                    placeholder="# BOARD_PLAYBOOK.md guidelines..."
                  />

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-500">
                      {canManageBoard
                        ? "Edits are saved as BOARD_PLAYBOOK.md instructions for AI planning."
                        : "Read-only — only Board PM or Workspace Owner can edit the playbook."}
                    </span>
                    {canManageBoard && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSaving}
                        onClick={() => void handleSavePlaybook()}
                      >
                        {isSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                        Save Playbook
                      </Button>
                    )}
                  </div>
                </>
              )}
            </Tabs.Content>

            <Tabs.Content value="srs" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              <div className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="srs-sprint-goal"
                    className="block text-xs font-semibold text-neutral-700"
                  >
                    Sprint goal <span className="font-normal text-neutral-400">(optional)</span>
                  </label>
                  <input
                    id="srs-sprint-goal"
                    type="text"
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder="e.g., Ship Wave 2 MVP"
                    className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-800 focus:border-primary-500 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="srs-requirements-input"
                    className="block text-xs font-semibold text-neutral-700"
                  >
                    SRS requirements
                  </label>
                  <textarea
                    id="srs-requirements-input"
                    value={srsText}
                    onChange={(e) => {
                      setSrsText(e.target.value);
                      if (!e.target.value.trim()) setSrsError(null);
                    }}
                    rows={5}
                    placeholder={`Paste SRS requirements (one per line):\n- Build REST API for user authentication\n- Design responsive dashboard modal UI\n- Write QA integration tests for login flow`}
                    className="w-full rounded-xl border border-neutral-200 p-3 text-xs leading-relaxed text-neutral-800 focus:border-primary-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  {isGenerating ? (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 text-xs text-primary-700"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Analyzing SRS requirements &amp; generating HITL sprint plan…
                    </span>
                  ) : (
                    <span />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={isGenerating}
                    onClick={() => void handleGeneratePlan()}
                  >
                    {isGenerating ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Generate Sprint Plan (HITL)
                  </Button>
                </div>

                {srsError && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-3 rounded-lg border border-red-200/80 bg-red-50/70 px-3 py-2 text-xs text-red-700"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{srsError}</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isGenerating}
                      onClick={() => void handleGeneratePlan()}
                      className="h-7 shrink-0 px-2.5 text-[11px]"
                    >
                      Retry
                    </Button>
                  </div>
                )}
              </div>

              {proposals.length > 0 && (
                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-neutral-700">
                      Generated Proposals ({proposals.length})
                    </h4>
                    {!proposalsMatchCurrentInput && (
                      <span className="text-[11px] text-amber-700">
                        Inputs changed — regenerate before approving.
                      </span>
                    )}
                  </div>
                  {proposals.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col gap-2.5 rounded-lg border border-neutral-200/80 bg-white p-3.5 transition-colors hover:border-neutral-300 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-neutral-900">
                          {p.payloadJson.title}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500">
                          {p.suggestedRole && (
                            <span className="rounded-md border border-neutral-200/80 bg-neutral-50 px-1.5 py-0.5 font-medium text-neutral-700">
                              {p.suggestedRole}
                            </span>
                          )}
                          {p.suggestedAssigneeName && (
                            <span>Assignee: {p.suggestedAssigneeName}</span>
                          )}
                          {p.payloadJson.priority && (
                            <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700">
                              {p.payloadJson.priority}
                            </span>
                          )}
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-medium ${
                              p.status === "APPROVED"
                                ? "bg-emerald-50 text-emerald-700"
                                : p.status === "REJECTED"
                                  ? "bg-red-50 text-red-700"
                                  : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                        {p.assignmentWarning ? (
                          <p className="mt-1.5 flex items-start gap-1 text-[11px] text-amber-700">
                            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>{p.assignmentWarning}</span>
                          </p>
                        ) : null}
                      </div>

                      {canManageBoard && p.status === "PENDING" && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              !canDecideDisplayedProposals || decidingProposalIds.includes(p.id)
                            }
                            onClick={() => void handleDecide(p.id, "APPROVE")}
                            className="h-7 gap-1 px-2.5 text-[11px]"
                          >
                            <Check className="h-3 w-3" />
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                              !canDecideDisplayedProposals || decidingProposalIds.includes(p.id)
                            }
                            onClick={() => void handleDecide(p.id, "REJECT")}
                            className="h-7 gap-1 px-2.5 text-[11px]"
                          >
                            <XCircle className="h-3 w-3" />
                            Reject
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Tabs.Content>
          </Tabs.Root>
        </DialogBody>
      </DialogContent>
    </DialogRoot>
  );
};
