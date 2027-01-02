import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { boardApi } from "@/apis/board.api";
import { KanbanBoard } from "../KanbanBoard";

vi.mock("@/hooks/useKanbanDnd", () => ({
  LIST_DROP_TARGET_PREFIX: "list-drop:",
  useKanbanDnd: () => ({
    sensors: [],
    activeCard: null,
    previewLists: [],
    handleDragStart: vi.fn(),
    handleDragOver: vi.fn(),
    handleDragEnd: vi.fn(),
    handleDragCancel: vi.fn(),
  }),
}));

describe("KanbanBoard background", () => {
  it("applies the selected preset to the board canvas", () => {
    render(
      <KanbanBoard
        lists={[]}
        backgroundPreset="coast"
        onCommitMoveCard={vi.fn()}
        onAddCard={vi.fn()}
        onAddColumn={vi.fn()}
      />
    );

    const canvas = screen.getByRole("region", { name: "Board canvas" });
    expect(canvas.getAttribute("style")).toContain("#c7e7e2");
    expect(canvas.className).toContain("rounded-3xl");
  });

  it("renders authenticated backgroundUrl over backgroundPreset and falls back on error", async () => {
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:bg-1");
    URL.revokeObjectURL = vi.fn();
    try {
      vi.spyOn(boardApi, "fetchBoardMediaBlob").mockResolvedValueOnce(
        new Blob(["webp"], { type: "image/webp" })
      );

      const { rerender } = render(
        <KanbanBoard
          lists={[]}
          backgroundPreset="meadow"
          backgroundUrl="/api/v1/boards/b-1/background/bg-1.webp"
          onCommitMoveCard={vi.fn()}
          onAddCard={vi.fn()}
          onAddColumn={vi.fn()}
        />
      );

      await waitFor(() => {
        const style =
          screen.getByRole("region", { name: "Board canvas" }).getAttribute("style") ?? "";
        expect(style).toContain("blob:bg-1");
      });

      vi.spyOn(boardApi, "fetchBoardMediaBlob").mockRejectedValueOnce(new Error("404"));
      rerender(
        <KanbanBoard
          lists={[]}
          backgroundPreset="meadow"
          backgroundUrl="/api/v1/boards/b-1/background/missing.webp"
          onCommitMoveCard={vi.fn()}
          onAddCard={vi.fn()}
          onAddColumn={vi.fn()}
        />
      );

      await waitFor(() => {
        const style =
          screen.getByRole("region", { name: "Board canvas" }).getAttribute("style") ?? "";
        expect(style).toContain("#d9ebcf");
      });
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });
});
