import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BoardActionMenu } from "../BoardActionMenu";
import type { Board } from "@/types";

const activeBoard: Board = {
  id: "board-1",
  workspaceId: "ws-1",
  name: "Product Roadmap",
  title: "Product Roadmap",
  status: "active",
  updatedAt: "2026-10-24T10:00:00.000Z",
  createdAt: "2026-10-20T10:00:00.000Z",
};

describe("BoardActionMenu", () => {
  it("calls onOpen and onArchive for an active board", async () => {
    const onOpen = vi.fn();
    const onArchive = vi.fn();

    render(<BoardActionMenu board={activeBoard} onOpen={onOpen} onArchive={onArchive} />);

    fireEvent.keyDown(screen.getByRole("button", { name: /Actions for Product Roadmap/i }), {
      key: "Enter",
    });

    fireEvent.click(await screen.findByRole("menuitem", { name: /Open Board/i }));
    expect(onOpen).toHaveBeenCalledWith(activeBoard);

    fireEvent.keyDown(screen.getByRole("button", { name: /Actions for Product Roadmap/i }), {
      key: "Enter",
    });

    fireEvent.click(await screen.findByRole("menuitem", { name: /Archive Board/i }));
    expect(onArchive).toHaveBeenCalledWith("board-1");
  });

  it("hides Archive Board when onArchive is omitted", async () => {
    render(<BoardActionMenu board={activeBoard} onOpen={vi.fn()} />);

    fireEvent.keyDown(screen.getByRole("button", { name: /Actions for Product Roadmap/i }), {
      key: "Enter",
    });

    expect(await screen.findByRole("menuitem", { name: /Open Board/i })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /Archive Board/i })).toBeNull();
  });

  it("copies board share URL from Copy board link menu item", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<BoardActionMenu board={activeBoard} onOpen={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole("button", { name: /Actions for Product Roadmap/i }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Copy board link/i }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/boards/board-1`);
  });
});
