import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { SemanticSearchBox } from "../SemanticSearchBox";
import { SemanticAnswerCard } from "../SemanticAnswerCard";
import type { RAGAnswer, RAGCitation } from "@/types/knowledge-base";

const sampleCitation: RAGCitation = {
  chunkId: "c-1",
  documentId: "d-1",
  fileName: "Sprint_Plan.pdf",
  pageNumber: 3,
  snippet: "Sprint closes on November 20 with final QA.",
};

describe("SemanticSearchBox & SemanticAnswerCard", () => {
  it("submits search question on button click", () => {
    const onSearch = vi.fn();
    render(<SemanticSearchBox onSearch={onSearch} isLoading={false} />);
    const input = screen.getByPlaceholderText(/Ask any question against your project knowledge/i);
    fireEvent.change(input, { target: { value: "What is the sprint deadline?" } });
    fireEvent.click(screen.getByRole("button", { name: /Ask RAG/i }));
    expect(onSearch).toHaveBeenCalledWith("What is the sprint deadline?");
  });

  it("renders synthesized answer, clickable citation, and passes context to onContinueInChat", () => {
    const onSelectCitation = vi.fn();
    const onContinueInChat = vi.fn();
    const mockAnswer: RAGAnswer = {
      question: "What is the sprint deadline?",
      boardId: "b-1",
      answer: "The sprint deadline is November 20.",
      refused: false,
      citations: [sampleCitation],
    };
    render(
      <SemanticAnswerCard
        answer={mockAnswer}
        onClear={vi.fn()}
        onSelectCitation={onSelectCitation}
        onContinueInChat={onContinueInChat}
      />
    );
    expect(screen.getByText("The sprint deadline is November 20.")).toBeDefined();
    expect(screen.getByText(/Sprint_Plan\.pdf/i)).toBeDefined();
    expect(screen.getByText(/Page 3/i)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Sprint_Plan\.pdf/i }));
    expect(onSelectCitation).toHaveBeenCalledWith(sampleCitation);

    fireEvent.click(screen.getByRole("button", { name: /Continue in AI Assistant/i }));
    expect(onContinueInChat).toHaveBeenCalledWith({
      question: "What is the sprint deadline?",
      citations: [sampleCitation],
    });
  });

  it("renders streaming text and citations while streaming", () => {
    render(
      <SemanticAnswerCard
        answer={null}
        streamingText="Streaming partial answer..."
        streamingCitations={[sampleCitation]}
        isStreaming={true}
        onClear={vi.fn()}
      />
    );

    expect(screen.getByText(/Streaming partial answer\.\.\./i)).toBeDefined();
    expect(screen.getByText(/Generating/i)).toBeDefined();
    expect(screen.getByText(/Sprint_Plan\.pdf/i)).toBeDefined();
  });

  it("renders refused answer state clearly", () => {
    const refusedAnswer: RAGAnswer = {
      question: "What is the CEO's Wi-Fi password?",
      boardId: "b-1",
      answer: "No relevant evidence found in the board documents.",
      refused: true,
      citations: [],
    };
    render(<SemanticAnswerCard answer={refusedAnswer} onClear={vi.fn()} />);
    expect(screen.getByText(/Not grounded in documents/i)).toBeDefined();
    expect(screen.getByText(/No relevant evidence found in the board documents\./i)).toBeDefined();
  });
});
