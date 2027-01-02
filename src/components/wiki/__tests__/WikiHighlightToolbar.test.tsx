import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { WikiHighlightToolbar } from "../WikiHighlightToolbar";
import { cardApi } from "@/apis/card.api";
import { listApi } from "@/apis/list.api";

vi.mock("@/apis/card.api", () => ({
  cardApi: {
    createCard: vi.fn(),
  },
}));

vi.mock("@/apis/list.api", () => ({
  listApi: {
    getBoardLists: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("WikiHighlightToolbar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listApi.getBoardLists).mockResolvedValue([
      {
        id: "list-1",
        boardId: "b-1",
        name: "To Do",
        position: 0,
        status: "ACTIVE",
        category: "TODO",
        cards: [],
        createdAt: "2026-12-20T00:00:00.000Z",
        updatedAt: "2026-12-20T00:00:00.000Z",
      },
    ]);
  });

  it("renders toolbar actions and invokes Ask AI callback", () => {
    const onAskAi = vi.fn();
    const onDismiss = vi.fn();

    render(
      <WikiHighlightToolbar
        selectedText="Enforce RBAC in SQL"
        pageSlug="security-spec"
        pageId="p-1"
        boards={[{ id: "b-1", name: "Core Board" }]}
        onAskAi={onAskAi}
        onDismiss={onDismiss}
      />
    );

    expect(screen.getByRole("button", { name: /Create Card/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Ask AI/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Copy quote/i })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Ask AI/i }));
    expect(onAskAi).toHaveBeenCalledWith("Enforce RBAC in SQL");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("opens Create Card modal and submits with [[slug]] back-reference", async () => {
    vi.mocked(cardApi.createCard).mockResolvedValueOnce({} as never);
    const onDismiss = vi.fn();

    render(
      <WikiHighlightToolbar
        selectedText="Migrate wiki chunk table"
        pageSlug="architecture-api"
        pageId="p-2"
        boards={[{ id: "b-1", name: "Core Board" }]}
        onAskAi={vi.fn()}
        onDismiss={onDismiss}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Create Card/i }));
    await waitFor(() => {
      expect(listApi.getBoardLists).toHaveBeenCalledWith("b-1");
    });

    const dialog = screen.getByRole("dialog", { name: /Create card from highlight/i });
    const submitBtn = within(dialog).getByRole("button", { name: /^Create card$/i });
    await waitFor(() => {
      expect((submitBtn as HTMLButtonElement).disabled).toBe(false);
    });

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(cardApi.createCard).toHaveBeenCalledWith("list-1", {
        title: "Migrate wiki chunk table",
        description: "> Migrate wiki chunk table\n\nFrom wiki: [[architecture-api]]",
      });
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
