import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { boardApi } from "@/apis/board.api";
import { BoardCard } from "../BoardCard";
import type { Board } from "@/types";

vi.mock("../BoardActionMenu", () => ({
  BoardActionMenu: () => <button type="button" aria-label="Board actions" />,
}));

const board: Board = {
  id: "board-1",
  workspaceId: "workspace-1",
  name: "Product Roadmap",
  title: "Product Roadmap",
  description: "Plan the next product release.",
  status: "active",
  coverColor: "#2563EB",
  coverUrl: null,
  members: [
    { id: "member-1", name: "Alex Kim", initials: "AK" },
    { id: "member-2", name: "Sam Lee", initials: "SL" },
  ],
  updatedAt: "2026-10-24T10:00:00.000Z",
  createdAt: "2026-10-20T10:00:00.000Z",
};

describe("BoardCard", () => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  afterEach(() => {
    cleanup();
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  });

  it("shows the board cover, updated time, and member count in the card layout", () => {
    const { container } = render(<BoardCard board={board} onClick={vi.fn()} />);
    expect(container.querySelector('button button, [role="button"] button')).toBeNull();

    expect(screen.getByTestId("board-card-cover").getAttribute("style")).toContain(
      "background-color: rgb(37, 99, 235)"
    );
    expect(screen.getByText(/Updated/)).toBeTruthy();
    expect(screen.getByText("2 members")).toBeTruthy();
  });

  it("renders authenticated cover image and falls back to coverColor on image error", async () => {
    URL.createObjectURL = vi.fn(() => "blob:cover-1");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(boardApi, "fetchBoardMediaBlob").mockResolvedValueOnce(
      new Blob(["png"], { type: "image/png" })
    );

    const { unmount } = render(
      <BoardCard
        board={{ ...board, coverUrl: "/api/v1/boards/board-1/cover/cover-1.png" }}
        onClick={vi.fn()}
      />
    );

    await waitFor(() => {
      const img = screen.getByTestId("board-card-cover").querySelector("img");
      expect(img?.getAttribute("src")).toBe("blob:cover-1");
    });

    const img = screen.getByTestId("board-card-cover").querySelector("img")!;
    fireEvent.error(img);

    expect(screen.getByTestId("board-card-cover").querySelector("img")).toBeNull();
    expect(screen.getByTestId("board-card-cover").getAttribute("style")).toContain(
      "background-color: rgb(37, 99, 235)"
    );

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:cover-1");
  });
});
