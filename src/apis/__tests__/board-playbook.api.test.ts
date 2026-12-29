import { describe, expect, it, vi } from "vitest";
import { apiClient } from "@/apis/client";
import { boardPlaybookApi } from "@/apis/board-playbook.api";

describe("boardPlaybookApi.generateSrsPlan", () => {
  it("uses a 100s timeout to cover BE primary + fallback 45s provider calls", async () => {
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          conversationId: "conv-1",
          playbookTemplate: "SOFTWARE_SCRUM",
          targetList: { id: "list-1", name: "To Do" },
          proposals: [],
        },
      },
    });

    try {
      await boardPlaybookApi.generateSrsPlan("board-1", { srsText: "Build Auth API" });
      expect(postSpy).toHaveBeenCalledWith(
        "/boards/board-1/ai/srs-plan",
        { srsText: "Build Auth API" },
        { timeout: 100_000 }
      );
    } finally {
      postSpy.mockRestore();
    }
  });
});
