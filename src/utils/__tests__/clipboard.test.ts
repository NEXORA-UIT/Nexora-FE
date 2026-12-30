import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAssistantShareUrl,
  buildBoardShareUrl,
  buildCardShareUrl,
  copyTextToClipboard,
} from "../clipboard";

describe("clipboard helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses navigator.clipboard.writeText when available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const ok = await copyTextToClipboard("https://nexora.app/boards/b1");
    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://nexora.app/boards/b1");
  });

  it("returns false for empty text without calling clipboard", async () => {
    const ok = await copyTextToClipboard("");
    expect(ok).toBe(false);
  });

  it("builds absolute share URLs for boards, cards, and assistant conversations", () => {
    const origin = window.location.origin;
    expect(buildBoardShareUrl("b-1")).toBe(`${origin}/boards/b-1`);
    expect(buildCardShareUrl("b-1", "c-1")).toBe(`${origin}/boards/b-1?cardId=c-1`);
    expect(buildAssistantShareUrl("b-1")).toBe(`${origin}/assistant?boardId=b-1`);
    expect(buildAssistantShareUrl("b-1", "conv-9")).toBe(
      `${origin}/assistant?boardId=b-1&conversationId=conv-9`
    );
  });
});
