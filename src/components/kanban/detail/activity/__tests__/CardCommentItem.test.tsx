import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardCommentItem } from "../CardCommentItem";
import type { CardComment } from "@/types";

describe("CardCommentItem", () => {
  it("renders comment markdown safely with single-line breaks", () => {
    const comment: CardComment = {
      id: "cm-1",
      cardId: "c-1",
      userId: "u-1",
      content: "**First line**\nSecond line [bad](javascript:alert(1))",
      author: { id: "u-1", name: "Alice", initials: "AL" },
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
    } as CardComment;

    const { container } = render(
      <CardCommentItem
        comment={comment}
        effectiveUserId="u-2"
        isEditing={false}
        editText=""
        isSavingEdit={false}
        isConfirmingDelete={false}
        isDeleting={false}
        onStartEdit={vi.fn()}
        onCancelEdit={vi.fn()}
        onEditTextChange={vi.fn()}
        onSaveEdit={vi.fn()}
        onToggleConfirmDelete={vi.fn()}
        onCancelConfirmDelete={vi.fn()}
        onConfirmDelete={vi.fn()}
        canUpdateComment={false}
        canDeleteComment={false}
      />
    );

    expect(screen.getByText("First line").tagName).toBe("STRONG");
    expect(container.querySelector("br")).not.toBeNull();
    expect(screen.getByText("bad").closest("a")).toBeNull();
  });
});
