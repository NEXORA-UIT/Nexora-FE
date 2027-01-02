import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { buildInitialDraft, buildEditedPayload, formatDecisionResult } from "../proposal-utils";
import { ChatInputBar } from "../ChatInputBar";
it("retains concurrent edit guards, labels and task toggles when clearing card text", () => {
  const fields = {
    cardId: "card",
    expectedUpdatedAt: "2026-12-30T00:00:00Z",
    labelIds: ["label"],
    toggleTaskIds: ["task"],
  };
  const draft = buildInitialDraft("UPDATE_CARD", {
    ...fields,
    description: "before",
    dueDate: "2026-12-30",
  });
  draft.items[0].description = "";
  expect(buildEditedPayload(draft).payload).toEqual({ ...fields, description: null });
});
it.each(["ADD_CARD_COMMENT", "CREATE_QUICK_NOTE"])("rejects blank %s", (action) => {
  expect(
    buildEditedPayload(buildInitialDraft(action, { content: "   ", cardId: "card" })).payload
  ).toBeNull();
});
it("keeps card jump targets for mutations", () => {
  for (const action of ["UPDATE_CARD", "ARCHIVE_CARD"])
    expect(formatDecisionResult(action, { card: { id: "one" } }).primaryCardId).toBe("one");
  expect(
    formatDecisionResult("ADD_CARD_COMMENT", { comment: { cardId: "one" } }).primaryCardId
  ).toBe("one");
  expect(
    formatDecisionResult("CREATE_QUICK_NOTE", { quickNote: { id: "note" } }).primaryCardId
  ).toBeNull();
});
it("sends only the supported GitHub context toggle", () => {
  const send = vi.fn();
  render(<ChatInputBar onSendMessage={send} initialValue="hello" />);
  fireEvent.click(screen.getByRole("button", { name: /github/i }));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(send).toHaveBeenCalledWith("hello", { githubEnabled: true });
});
