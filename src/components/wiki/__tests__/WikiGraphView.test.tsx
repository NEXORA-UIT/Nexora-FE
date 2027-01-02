import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WikiGraphView } from "../WikiGraphView";
import type { WikiGraphEdge, WikiGraphNode } from "@/types/wiki";

const nodes: WikiGraphNode[] = [
  { id: "w-1", type: "WIKI_PAGE", label: "Architecture Spec", slug: "architecture-spec" },
  { id: "c-1", type: "CARD", label: "Implement RBAC", boardId: "b-1", cardKey: "NEX-1" },
  {
    id: "pr-1",
    type: "GITHUB_PR",
    label: "PR #42 Wiki RAG",
    url: "https://github.com/NEXORA-UIT/be/pull/42",
  },
  {
    id: "pr-bad",
    type: "GITHUB_PR",
    label: "PR #99 Unsafe",
    url: "javascript:alert(1)",
  },
  { id: "d-1", type: "DOCUMENT", label: "Onboarding.pdf" },
];

const edges: WikiGraphEdge[] = [
  { id: "e-1", source: "w-1", target: "c-1", linkType: "CARD" },
  { id: "e-2", source: "w-1", target: "pr-1", linkType: "GITHUB_PR" },
  { id: "e-3", source: "w-1", target: "d-1", linkType: "WIKI_PAGE" },
];

describe("WikiGraphView", () => {
  it("renders nodes and edges and filters by type chip and search query", () => {
    render(
      <WikiGraphView
        nodes={nodes}
        edges={edges}
        onOpenWikiPage={vi.fn()}
        onOpenBoardCard={vi.fn()}
        onOpenDocuments={vi.fn()}
      />
    );

    expect(screen.getByTestId("wiki-graph-svg")).toBeDefined();
    expect(screen.getByRole("button", { name: /Wiki page: Architecture Spec/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Card: Implement RBAC/i })).toBeDefined();

    // Filter to Cards only
    fireEvent.click(screen.getByRole("button", { name: /^Cards/i }));
    expect(screen.getByRole("button", { name: /Card: Implement RBAC/i })).toBeDefined();
    expect(screen.queryByRole("button", { name: /Wiki page: Architecture Spec/i })).toBeNull();

    // Reset filter to All and search
    fireEvent.click(screen.getByRole("button", { name: /^All/i }));
    fireEvent.change(screen.getByRole("textbox", { name: /Search graph nodes/i }), {
      target: { value: "Onboarding" },
    });
    expect(screen.getByRole("button", { name: /Document: Onboarding\.pdf/i })).toBeDefined();
    expect(screen.queryByRole("button", { name: /Card: Implement RBAC/i })).toBeNull();
  });

  it("supports zoom in, zoom out, and reset view transform", () => {
    render(
      <WikiGraphView
        nodes={nodes}
        edges={edges}
        onOpenWikiPage={vi.fn()}
        onOpenBoardCard={vi.fn()}
        onOpenDocuments={vi.fn()}
      />
    );

    const group = screen.getByTestId("wiki-graph-transform");
    expect(group.getAttribute("transform")).toBe("translate(0, 0) scale(1)");

    fireEvent.click(screen.getByRole("button", { name: /Zoom in/i }));
    expect(group.getAttribute("transform")).toBe("translate(0, 0) scale(1.2)");

    fireEvent.click(screen.getByRole("button", { name: /Zoom out/i }));
    expect(group.getAttribute("transform")).toBe("translate(0, 0) scale(1)");

    fireEvent.click(screen.getByRole("button", { name: /Zoom in/i }));
    fireEvent.click(screen.getByRole("button", { name: /Reset view/i }));
    expect(group.getAttribute("transform")).toBe("translate(0, 0) scale(1)");
  });

  it("opens side preview on click, jumps to target, and blocks unsafe PR URLs", () => {
    const onOpenWikiPage = vi.fn();
    const onOpenBoardCard = vi.fn();
    const onOpenDocuments = vi.fn();

    render(
      <WikiGraphView
        nodes={nodes}
        edges={edges}
        onOpenWikiPage={onOpenWikiPage}
        onOpenBoardCard={onOpenBoardCard}
        onOpenDocuments={onOpenDocuments}
      />
    );

    // Click Wiki page node
    fireEvent.click(screen.getByRole("button", { name: /Wiki page: Architecture Spec/i }));
    expect(screen.getByRole("complementary", { name: /Selected graph node details/i })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Open wiki page/i }));
    expect(onOpenWikiPage).toHaveBeenCalledWith("w-1");

    // Click Card node
    fireEvent.click(screen.getByRole("button", { name: /Card: Implement RBAC/i }));
    fireEvent.click(screen.getByRole("button", { name: /Open board card/i }));
    expect(onOpenBoardCard).toHaveBeenCalledWith("b-1", "c-1");

    // Safe PR URL renders anchor
    fireEvent.click(screen.getByRole("button", { name: /Pull request: PR #42 Wiki RAG/i }));
    const prLink = screen.getByRole("link", { name: /Open pull request/i });
    expect(prLink.getAttribute("href")).toBe("https://github.com/NEXORA-UIT/be/pull/42");

    // Unsafe javascript: URL does NOT render link
    fireEvent.click(screen.getByRole("button", { name: /Pull request: PR #99 Unsafe/i }));
    expect(screen.queryByRole("link", { name: /Open pull request/i })).toBeNull();
    expect(screen.getByText(/External URL unavailable/i)).toBeDefined();
  });

  it("toggles between Graph and accessible List mode and filters Needs review only", () => {
    const nodesWithStale: WikiGraphNode[] = [
      { ...nodes[0], isPotentiallyStale: true },
      nodes[1],
    ];

    render(
      <WikiGraphView
        nodes={nodesWithStale}
        edges={edges}
        onOpenWikiPage={vi.fn()}
        onOpenBoardCard={vi.fn()}
        onOpenDocuments={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^List$/i }));
    expect(screen.getByText("Architecture Spec")).toBeDefined();
    expect(screen.getByText("Implement RBAC")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Needs review only/i }));
    expect(screen.getByText("Architecture Spec")).toBeDefined();
    expect(screen.queryByText("Implement RBAC")).toBeNull();
  });
});
