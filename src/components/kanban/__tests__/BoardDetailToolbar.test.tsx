import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BoardDetailToolbar } from "../BoardDetailToolbar";
import type { BoardCardFilters } from "@/types";

describe("BoardDetailToolbar filters", () => {
  it("opens filters and reports selected priority to the parent", () => {
    const filters: BoardCardFilters = {
      statusGroup: "ALL",
      priority: "ALL",
      assigneeIds: [],
      dueDate: "ALL",
      labelIds: [],
    };
    const onFiltersChange = vi.fn();
    render(
      <BoardDetailToolbar
        activeView="board"
        onViewChange={vi.fn()}
        backgroundPreset="aurora"
        onBackgroundChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        filters={filters}
        onFiltersChange={onFiltersChange}
        members={[]}
        labels={[]}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(screen.getByRole("region", { name: "Card filters" })).toBeDefined();
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by priority" }), {
      target: { value: "URGENT" },
    });
    expect(onFiltersChange).toHaveBeenCalledWith({ ...filters, priority: "URGENT" });
  });

  it("offers board labels as a filter", () => {
    const filters: BoardCardFilters = {
      statusGroup: "ALL",
      priority: "ALL",
      assigneeIds: [],
      dueDate: "ALL",
      labelIds: [],
    };
    const onFiltersChange = vi.fn();
    render(
      <BoardDetailToolbar
        activeView="board"
        onViewChange={vi.fn()}
        backgroundPreset="aurora"
        onBackgroundChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        filters={filters}
        onFiltersChange={onFiltersChange}
        members={[]}
        labels={[{ id: "label-1", boardId: "board-1", name: "Bug" }]}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const labelSelect = screen.getByRole("listbox", {
      name: "Filter by label",
    }) as HTMLSelectElement;
    labelSelect.options[0]!.selected = true;
    fireEvent.change(labelSelect);
    expect(onFiltersChange).toHaveBeenCalledWith({ ...filters, labelIds: ["label-1"] });
  });

  it("lets the user choose a board background", () => {
    const onBackgroundChange = vi.fn();
    const filters: BoardCardFilters = {
      statusGroup: "ALL",
      priority: "ALL",
      assigneeIds: [],
      dueDate: "ALL",
      labelIds: [],
    };

    render(
      <BoardDetailToolbar
        activeView="board"
        onViewChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        filters={filters}
        onFiltersChange={vi.fn()}
        members={[]}
        labels={[]}
        backgroundPreset="aurora"
        onBackgroundChange={onBackgroundChange}
      />
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Board background" }), {
      target: { value: "coast" },
    });

    expect(onBackgroundChange).toHaveBeenCalledWith("coast");
  });

  it("supports uploading/removing custom background and respects read-only RBAC", () => {
    const onUploadBackground = vi.fn();
    const onDeleteBackground = vi.fn();
    const onBackgroundValidationError = vi.fn();
    const filters: BoardCardFilters = {
      statusGroup: "ALL",
      priority: "ALL",
      assigneeIds: [],
      dueDate: "ALL",
      labelIds: [],
    };

    const { rerender } = render(
      <BoardDetailToolbar
        activeView="board"
        onViewChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        filters={filters}
        onFiltersChange={vi.fn()}
        members={[]}
        labels={[]}
        backgroundPreset="aurora"
        backgroundUrl="/api/v1/boards/b-1/background/bg.png"
        onBackgroundChange={vi.fn()}
        onUploadBackground={onUploadBackground}
        onDeleteBackground={onDeleteBackground}
        onBackgroundValidationError={onBackgroundValidationError}
        canManageBackground={true}
      />
    );

    const fileInput = screen.getByLabelText("Upload background image") as HTMLInputElement;
    const svg = new File(["<svg/>"], "bg.svg", { type: "image/svg+xml" });
    fireEvent.change(fileInput, { target: { files: [svg] } });
    expect(onBackgroundValidationError).toHaveBeenCalled();
    expect(onUploadBackground).not.toHaveBeenCalled();

    const png = new File(["png"], "bg.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [png] } });
    expect(onUploadBackground).toHaveBeenCalledWith(png);

    fireEvent.click(screen.getByRole("button", { name: "Remove background image" }));
    expect(onDeleteBackground).toHaveBeenCalled();

    rerender(
      <BoardDetailToolbar
        activeView="board"
        onViewChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        filters={filters}
        onFiltersChange={vi.fn()}
        members={[]}
        labels={[]}
        backgroundPreset="aurora"
        backgroundUrl="/api/v1/boards/b-1/background/bg.png"
        onBackgroundChange={vi.fn()}
        onUploadBackground={onUploadBackground}
        onDeleteBackground={onDeleteBackground}
        canManageBackground={false}
      />
    );

    expect(
      (screen.getByRole("combobox", { name: "Board background" }) as HTMLSelectElement).disabled
    ).toBe(true);
    expect(screen.queryByRole("button", { name: /background image/i })).toBeNull();
  });
  it("hides Background and Archived lists controls on Calendar and Planning views", () => {
    const filters: BoardCardFilters = {
      statusGroup: "ALL",
      priority: "ALL",
      assigneeIds: [],
      dueDate: "ALL",
      labelIds: [],
    };
    const { rerender } = render(
      <BoardDetailToolbar
        activeView="calendar"
        onViewChange={vi.fn()}
        backgroundPreset="aurora"
        onBackgroundChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        filters={filters}
        onFiltersChange={vi.fn()}
        members={[]}
        labels={[]}
      />
    );
    expect(screen.queryByRole("combobox", { name: "Board background" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Archived lists/i })).toBeNull();
    expect(screen.getByPlaceholderText("Search cards...")).toBeDefined();

    rerender(
      <BoardDetailToolbar
        activeView="planning"
        onViewChange={vi.fn()}
        backgroundPreset="aurora"
        onBackgroundChange={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        filters={filters}
        onFiltersChange={vi.fn()}
        members={[]}
        labels={[]}
      />
    );
    expect(screen.queryByRole("combobox", { name: "Board background" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Archived lists/i })).toBeNull();
  });
});
