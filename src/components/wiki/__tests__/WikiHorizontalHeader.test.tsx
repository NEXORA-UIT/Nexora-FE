import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WikiHorizontalHeader } from "../WikiHorizontalHeader";

vi.mock("@/stores/workspace.store", () => ({
  useWorkspaceStore: (selector: (s: {
    workspaces: Array<{ id: string; name: string }>;
    activeWorkspaceId: string;
    setActiveWorkspaceId: (id: string) => void;
  }) => unknown) =>
    selector({
      workspaces: [
        { id: "ws-1", name: "Engineering" },
        { id: "ws-2", name: "Design" },
      ],
      activeWorkspaceId: "ws-1",
      setActiveWorkspaceId: vi.fn(),
    }),
}));

describe("WikiHorizontalHeader", () => {
  it("renders horizontal tabs with zero aside elements and triggers New page", () => {
    const onSelectTab = vi.fn();
    const onNewPage = vi.fn();

    const { container } = render(
      <WikiHorizontalHeader
        activeTab="home"
        filesCount={4}
        searchQuery=""
        onSearchChange={vi.fn()}
        onSelectTab={onSelectTab}
        onNewPage={onNewPage}
      />
    );

    expect(container.querySelector("aside")).toBeNull();
    expect(screen.getByText("Engineering")).toBeDefined();
    expect(screen.getByText("Wiki")).toBeDefined();
    expect(screen.getByText("4")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Files/i }));
    expect(onSelectTab).toHaveBeenCalledWith("files");

    fireEvent.click(screen.getByRole("button", { name: /New page/i }));
    expect(onNewPage).toHaveBeenCalledTimes(1);
  });
});
