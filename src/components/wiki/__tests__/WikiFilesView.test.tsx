import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WikiFilesView } from "../WikiFilesView";
import { wikiApi } from "@/apis/wiki.api";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("WikiFilesView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders From #NEX-12 badge, navigates to card, filters by source, and retries FAILED files", async () => {
    const listSpy = vi.spyOn(wikiApi, "listWorkspaceFiles").mockResolvedValue({
      items: [
        {
          id: "doc-1",
          fileName: "Spec.pdf",
          sizeBytes: 2048,
          status: "READY",
          boardId: "b-1",
          boardName: "Core Platform",
          sourceType: "card_attachment",
          sourceCardId: "card-12",
          sourceCardKey: "NEX-12",
          usedInCount: 2,
        },
        {
          id: "doc-2",
          fileName: "Broken.pdf",
          sizeBytes: 1024,
          status: "FAILED",
          boardId: "b-1",
          boardName: "Core Platform",
          sourceType: "wiki_upload",
        },
        {
          id: "doc-3",
          fileName: "Diagram.png",
          sizeBytes: 512,
          status: "UNSUPPORTED",
          boardId: "b-1",
          boardName: "Core Platform",
          sourceType: "card_attachment",
        },
      ],
      total: 3,
    });
    const retrySpy = vi
      .spyOn(wikiApi, "retryWorkspaceFile")
      .mockResolvedValueOnce({ id: "doc-2", status: "PENDING" });
    const onOpenCard = vi.fn();

    render(
      <WikiFilesView
        workspaceId="ws-1"
        boards={[{ id: "b-1", name: "Core Platform" }]}
        canManage={true}
        onOpenCard={onOpenCard}
      />
    );

    const badge = await screen.findByRole("button", { name: /From #NEX-12/i });
    expect(badge.textContent).toContain("+1");
    expect(screen.getByText("Not indexed")).toBeDefined();

    fireEvent.click(badge);
    expect(onOpenCard).toHaveBeenCalledWith("b-1", "card-12");

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => expect(retrySpy).toHaveBeenCalledWith("ws-1", "doc-2"));

    fireEvent.change(screen.getByRole("combobox", { name: /Filter by source/i }), {
      target: { value: "card_attachment" },
    });
    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(
        "ws-1",
        expect.objectContaining({ source: "card_attachment" })
      );
    });
  });
});
