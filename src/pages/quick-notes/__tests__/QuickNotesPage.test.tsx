import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickNotesPage } from "../QuickNotesPage";

const mockConvert = vi.fn();
const mockUpdate = vi.fn();
const mockCreate = vi.fn();
const mockLoadBoardLists = vi.fn();

vi.mock("@/hooks", () => ({
  useQuickNotes: () => ({
    workspace: { id: "ws-1", name: "Core WS" },
    notes: [
      {
        id: "n-1",
        content: "**Bold note**\nLine 2 [evil](javascript:alert(1))",
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
        convertedAt: null,
        convertedCardId: null,
      },
    ],
    boards: [{ id: "b-1", name: "Sprint 1" }],
    lists: [{ id: "l-1", name: "To Do" }],
    isLoading: false,
    error: null,
    reload: vi.fn(),
    loadBoardLists: mockLoadBoardLists,
    create: mockCreate,
    update: mockUpdate,
    remove: vi.fn(),
    convert: mockConvert,
  }),
}));

describe("QuickNotesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConvert.mockResolvedValue({ card: { id: "c-9", boardId: "b-1" } });
    mockLoadBoardLists.mockResolvedValue(undefined);
    mockUpdate.mockResolvedValue(undefined);
  });

  it("removes the standalone Create a Card in section, renders notes as Markdown, and converts via popover", async () => {
    const { container } = render(
      <MemoryRouter>
        <QuickNotesPage />
      </MemoryRouter>
    );

    expect(container.querySelector("main")).toBeNull();
    expect(screen.queryByText("Create a Card in")).toBeNull();
    expect(screen.getByText("Bold note").tagName).toBe("STRONG");
    expect(container.querySelector("br")).not.toBeNull();
    expect(screen.getByText("evil").closest("a")).toBeNull();

    // Open Convert to Card popover on the note card
    fireEvent.click(screen.getByRole("button", { name: /Convert to Card/i }));
    expect(screen.getByRole("dialog", { name: "Convert note to Card" })).toBeDefined();

    fireEvent.change(screen.getByLabelText("Target board"), { target: { value: "b-1" } });
    await waitFor(() => expect(mockLoadBoardLists).toHaveBeenCalledWith("b-1"));
    fireEvent.change(screen.getByLabelText("Target list"), { target: { value: "l-1" } });
    fireEvent.click(screen.getByRole("button", { name: /^Convert$/i }));

    await waitFor(() => expect(mockConvert).toHaveBeenCalledWith("n-1", "b-1", "l-1"));
  });

  it("guards dirty edits on Cancel and saves via Ctrl+S", async () => {
    render(
      <MemoryRouter>
        <QuickNotesPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /^Edit$/i }));
    const editor = screen.getByLabelText("Note content");
    fireEvent.change(editor, { target: { value: "Changed note" } });
    expect(screen.getByText("Unsaved")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(screen.getByText(/Discard unsaved edits/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Keep editing/i }));

    fireEvent.keyDown(editor, { key: "s", ctrlKey: true });
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith("n-1", "Changed note"));
  });
});
