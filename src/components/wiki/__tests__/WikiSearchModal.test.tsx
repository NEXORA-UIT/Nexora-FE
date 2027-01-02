import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WikiSearchModal } from "../WikiSearchModal";
import { wikiApi } from "@/apis/wiki.api";
import type { WikiPageSummary } from "@/types/wiki";

const localPages: WikiPageSummary[] = [
  {
    id: "p-1",
    workspaceId: "ws-1",
    boardId: null,
    parentId: null,
    slug: "auth-spec",
    title: "Auth Spec",
    visibility: "WORKSPACE",
    allowedUserIds: [],
    allowedFunctionalRoles: [],
    isPinned: false,
    indexStatus: "READY",
    lastIndexedAt: null,
    chunkCount: 2,
    version: 1,
    createdBy: "u-1",
    updatedBy: "u-1",
    deletedAt: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  },
];

describe("WikiSearchModal", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("shows API search results, opens on Enter, and supports intentional Ask AI action", async () => {
    const searchSpy = vi.spyOn(wikiApi, "searchWorkspace").mockResolvedValue({
      items: [
        {
          id: "c-1",
          type: "card",
          title: "Fix JWT rotation",
          boardId: "b-1",
          cardKey: "NEX-42",
        },
      ],
      total: 1,
      counts: { page: 0, file: 0, card: 1 },
    });
    const onSelectCard = vi.fn();
    const onAskAi = vi.fn();

    render(
      <WikiSearchModal
        isOpen={true}
        workspaceId="ws-1"
        localPages={localPages}
        onClose={vi.fn()}
        onSelectPage={vi.fn()}
        onSelectFile={vi.fn()}
        onSelectCard={onSelectCard}
        onAskAi={onAskAi}
      />
    );

    const input = screen.getByRole("textbox", { name: /Quick search input/i });
    fireEvent.change(input, { target: { value: "JWT" } });

    await waitFor(() => expect(searchSpy).toHaveBeenCalled());
    expect(await screen.findByText("Fix JWT rotation")).toBeDefined();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectCard).toHaveBeenCalledWith("b-1", "c-1");

    fireEvent.click(screen.getByRole("button", { name: /Ask AI Copilot about/i }));
    expect(onAskAi).toHaveBeenCalledWith("JWT");
  });

  it("falls back to local wiki pages when search API fails", async () => {
    vi.spyOn(wikiApi, "searchWorkspace").mockRejectedValueOnce(new Error("Offline"));

    render(
      <WikiSearchModal
        isOpen={true}
        workspaceId="ws-1"
        localPages={localPages}
        onClose={vi.fn()}
        onSelectPage={vi.fn()}
        onSelectFile={vi.fn()}
        onSelectCard={vi.fn()}
        onAskAi={vi.fn()}
      />
    );

    const input = screen.getByRole("textbox", { name: /Quick search input/i });
    fireEvent.change(input, { target: { value: "Auth" } });

    expect(await screen.findByText("Auth Spec")).toBeDefined();
  });
});
