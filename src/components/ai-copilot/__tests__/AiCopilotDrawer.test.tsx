import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { aiApi } from "@/apis/ai.api";
import { ROUTES } from "@/constants/routes";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { AiCopilotDrawer } from "../AiCopilotDrawer";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe("AiCopilotDrawer", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(aiApi, "listConversations").mockResolvedValue([]);
    vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    useAiCopilotStore.getState().resetStore();
    useAiCopilotStore.setState({
      isOpen: true,
      activeBoardId: "b-1",
      messages: [
        {
          id: "m-1",
          sender: "assistant",
          text: "Hello! How can I help with this board?",
          timestamp: "10:00",
          citations: [],
          referencedCards: [{ label: "[C1]", card_id: "c-1", title: "First Card" }],
        },
      ],
    });
  });

  it("renders when open and displays messages and input", () => {
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText(/AI Copilot/i)).toBeDefined();
    expect(screen.getByText(/Hello! How can I help with this board\?/i)).toBeDefined();
    expect(screen.getByText("First Card")).toBeDefined();
  });

  it("calls onSelectCard when card chip in message is clicked", () => {
    const onSelectCard = vi.fn();
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={onSelectCard} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText("First Card"));
    expect(onSelectCard).toHaveBeenCalledWith("c-1");
  });

  it("closes drawer when close button is clicked", () => {
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /^Close$/i }));
    expect(useAiCopilotStore.getState().isOpen).toBe(false);
  });

  it("submits message when send button is clicked", () => {
    const sendMessageSpy = vi.spyOn(useAiCopilotStore.getState(), "sendMessage");

    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText("Message AI Assistant"), {
      target: { value: "Summarize progress" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Send$/i }));

    expect(sendMessageSpy).toHaveBeenCalledWith("Summarize progress", "b-1");
  });

  it("navigates to ROUTES.AI_ASSISTANT when maximize button is clicked", () => {
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /Open full page/i }));
    expect(mockNavigate).toHaveBeenCalledWith(`${ROUTES.AI_ASSISTANT}?boardId=b-1`);
  });
});
