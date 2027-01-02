import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/apis/client";
import { WikiPageEditor } from "../WikiPageEditor";
import type { WikiPageDetail } from "@/types/wiki";

const basePage: WikiPageDetail = {
  id: "p-1",
  workspaceId: "ws-1",
  boardId: null,
  parentId: null,
  slug: "overview",
  title: "Overview",
  contentMarkdown: "Initial text",
  visibility: "WORKSPACE",
  allowedUserIds: [],
  allowedFunctionalRoles: [],
  isPinned: false,
  indexStatus: "READY",
  lastIndexedAt: null,
  chunkCount: 1,
  version: 2,
  createdBy: "u-1",
  updatedBy: "u-1",
  deletedAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
};

describe("WikiPageEditor", () => {
  it("supports slash command insertion and [[ wikilink autocomplete", async () => {
    const onSave = vi.fn().mockResolvedValueOnce({ ...basePage, version: 3 });

    render(
      <WikiPageEditor
        page={basePage}
        allPages={[
          basePage,
          { ...basePage, id: "p-2", slug: "architecture-api", title: "Architecture & API" },
        ]}
        mode="edit"
        onSave={onSave}
        onReloadLatest={vi.fn()}
      />
    );

    const textarea = screen.getByLabelText("Wiki markdown editor") as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: "/head", selectionStart: 5 },
    });
    fireEvent.click(await screen.findByRole("option", { name: /\/heading/i }));
    expect(textarea.value).toContain("## Section title");

    fireEvent.change(textarea, {
      target: { value: "See [[arch", selectionStart: 10 },
    });
    fireEvent.click(await screen.findByRole("option", { name: /Architecture & API/i }));
    expect(textarea.value).toContain("[[architecture-api]]");

    fireEvent.click(screen.getByRole("button", { name: /Save/i }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        version: 2,
        title: "Overview",
        contentMarkdown: "See [[architecture-api]]",
      });
    });
  });

  it("shows 409 conflict banner with Reload latest action without overwriting draft", async () => {
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(new ApiError("Version conflict", "CONFLICT", 409));
    const onReloadLatest = vi.fn().mockResolvedValueOnce(undefined);

    render(
      <WikiPageEditor
        page={basePage}
        allPages={[basePage]}
        mode="edit"
        onSave={onSave}
        onReloadLatest={onReloadLatest}
      />
    );

    const textarea = screen.getByLabelText("Wiki markdown editor") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "My unsaved draft" } });
    fireEvent.click(screen.getByRole("button", { name: /Save/i }));

    expect(await screen.findByText(/This page was updated elsewhere/i)).toBeDefined();
    expect(textarea.value).toBe("My unsaved draft");

    fireEvent.click(screen.getByRole("button", { name: /Load latest version/i }));
    expect(onReloadLatest).toHaveBeenCalledTimes(1);
  });

  it("keeps Saved state visible when parent echoes back saved page version", async () => {
    const savedPage = {
      ...basePage,
      version: 3,
      contentMarkdown: "Updated text",
    };
    const onSave = vi.fn().mockResolvedValueOnce(savedPage);

    const { rerender } = render(
      <WikiPageEditor
        page={basePage}
        allPages={[basePage]}
        mode="edit"
        onSave={onSave}
        onReloadLatest={vi.fn()}
      />
    );

    const textarea = screen.getByLabelText("Wiki markdown editor") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Updated text" } });
    fireEvent.click(screen.getByRole("button", { name: /Save/i }));

    expect(await screen.findByText("Saved")).toBeDefined();

    rerender(
      <WikiPageEditor
        page={savedPage}
        allPages={[savedPage]}
        mode="edit"
        onSave={onSave}
        onReloadLatest={vi.fn()}
      />
    );

    expect(screen.getByText("Saved")).toBeDefined();
    expect(textarea.value).toBe("Updated text");
  });

  it("queues edits made while a save is in flight with the returned OCC version", async () => {
    let resolveFirst!: (value: typeof basePage) => void;
    const onSave = vi.fn().mockImplementationOnce(
      () => new Promise<typeof basePage>((resolve) => { resolveFirst = resolve; })
    ).mockResolvedValueOnce({ ...basePage, version: 4, contentMarkdown: "second draft" });
    render(
      <WikiPageEditor
        page={basePage}
        allPages={[basePage]}
        mode="edit"
        onSave={onSave}
        onReloadLatest={vi.fn()}
      />
    );
    const editor = screen.getByLabelText("Wiki markdown editor");
    fireEvent.change(editor, { target: { value: "first draft" } });
    fireEvent.click(screen.getByRole("button", { name: /Save/i }));
    fireEvent.change(editor, { target: { value: "second draft" } });

    resolveFirst({ ...basePage, version: 3, contentMarkdown: "first draft" });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1]?.[0]).toMatchObject({
      version: 3,
      contentMarkdown: "second draft",
    });
  });
});
