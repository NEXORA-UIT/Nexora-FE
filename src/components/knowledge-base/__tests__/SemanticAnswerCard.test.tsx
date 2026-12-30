import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SemanticAnswerCard } from "../SemanticAnswerCard";

describe("SemanticAnswerCard", () => {
  it("renders grounded RAG answers as safe Markdown", () => {
    const { container } = render(
      <SemanticAnswerCard
        answer={{
          boardId: "board-1",
          question: "How does deploy work?",
          answer: "Use **staging** first.\n\n[Unsafe](javascript:alert(1))\n\n- Step 1",
          refused: false,
          citations: [],
        }}
        onClear={vi.fn()}
      />
    );

    expect(screen.getByText("staging").tagName).toBe("STRONG");
    expect(screen.getByText("Step 1").closest("li")).not.toBeNull();
    expect(screen.getByText("Unsafe").closest("a")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });
});
