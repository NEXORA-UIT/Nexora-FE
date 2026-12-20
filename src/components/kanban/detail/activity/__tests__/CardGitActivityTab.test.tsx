import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CardGitActivityTab } from "../CardGitActivityTab";
import type { GitActivityItem } from "@/types";

const commitActivity: GitActivityItem = {
  id: "commit-1",
  cardId: "card-1",
  type: "COMMIT",
  identifier: "8f2c1ab",
  message: "feat: link commit #NEX-101",
  author: "datphan",
  url: "https://github.com/nexora/app/commit/8f2c1ab",
  timestamp: "2026-10-15T09:30:00.000Z",
};

const prActivities: GitActivityItem[] = [
  {
    id: "pr-open",
    cardId: "card-1",
    type: "PULL_REQUEST",
    identifier: "#41",
    message: "feat: draft webhook handler #NEX-101",
    author: "jack1e2401",
    branchName: "feat/ws3",
    prState: "OPEN",
    url: "https://github.com/nexora/app/pull/41",
    timestamp: "2026-10-16T10:00:00.000Z",
  },
  {
    id: "pr-merged",
    cardId: "card-1",
    type: "PULL_REQUEST",
    identifier: "#42",
    message: "feat: multi-repo github sync #NEX-101",
    author: "baonguyen",
    prState: "MERGED",
    url: "https://github.com/nexora/app/pull/42",
    timestamp: "2026-10-16T13:45:00.000Z",
  },
  {
    id: "pr-closed",
    cardId: "card-1",
    type: "PULL_REQUEST",
    identifier: "#43",
    message: "chore: abandoned experiment #NEX-101",
    author: "datphan",
    prState: "CLOSED",
    url: "https://github.com/nexora/app/pull/43",
    timestamp: "2026-10-16T15:00:00.000Z",
  },
];

describe("CardGitActivityTab", () => {
  it("renders commits and pull requests without any demo/mock banner", () => {
    render(
      <CardGitActivityTab
        items={[commitActivity, ...prActivities]}
        source="API"
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
      />
    );

    expect(screen.queryByText(/Demo data/i)).toBeNull();
    expect(screen.getByText(commitActivity.message)).toBeDefined();
    expect(
      screen.getByRole("link", { name: commitActivity.identifier }).getAttribute("target")
    ).toBe("_blank");
    expect(screen.getByText("OPEN")).toBeDefined();
    expect(screen.getByText("MERGED")).toBeDefined();
    expect(screen.getByText("CLOSED")).toBeDefined();
    expect(screen.getByText("feat/ws3")).toBeDefined();
  });

  it("explains the card reference syntax when there is no Git activity", () => {
    render(
      <CardGitActivityTab
        items={[]}
        source="API"
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
      />
    );
    expect(screen.getByText(/#NEX-xxx/)).toBeDefined();
  });
});
