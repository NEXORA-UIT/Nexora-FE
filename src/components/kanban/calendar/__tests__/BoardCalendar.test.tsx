import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BoardCalendar } from "../BoardCalendar";
import { MOCK_BOARD_DETAIL } from "@/mocks/data/kanban.mock";

function mockMatchMedia(matchesMap: Record<string, boolean>) {
  const original = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: matchesMap[query] ?? false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  return () => {
    window.matchMedia = original;
  };
}

describe("BoardCalendar", () => {
  let restoreMedia: (() => void) | null = null;

  afterEach(() => {
    restoreMedia?.();
    restoreMedia = null;
  });

  it("renders calendar toolbar, legend, and navigation buttons", () => {
    restoreMedia = mockMatchMedia({
      "(min-width: 768px)": true,
      "(min-width: 1024px)": true,
    });
    const handleCardClick = vi.fn();
    render(
      <BoardCalendar
        lists={MOCK_BOARD_DETAIL.lists}
        onCardClick={handleCardClick}
      />
    );

    expect(screen.getByRole("button", { name: /Previous month/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Next month/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Jump to current date/i })).toBeDefined();
    expect(screen.getByLabelText("Status legend")).toBeDefined();
    expect(screen.getByText("Mon")).toBeDefined();
  });

  it("advances month when clicking Next month button and returns to Today", () => {
    render(
      <BoardCalendar
        lists={MOCK_BOARD_DETAIL.lists}
        onCardClick={vi.fn()}
      />
    );

    const initialTitle = screen.getByRole("heading", { level: 2 }).textContent;
    fireEvent.click(screen.getByRole("button", { name: /Next month/i }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).not.toBe(initialTitle);

    fireEvent.click(screen.getByRole("button", { name: /Jump to current date/i }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(initialTitle);
  });

  it("renders only Agenda view on mobile (<768px) and keeps tray collapsed below 1024px", () => {
    restoreMedia = mockMatchMedia({
      "(min-width: 768px)": false,
      "(min-width: 1024px)": false,
    });
    render(
      <BoardCalendar
        lists={[
          {
            ...MOCK_BOARD_DETAIL.lists[0],
            cards: [
              {
                ...MOCK_BOARD_DETAIL.lists[0].cards[0],
                startDate: null,
                dueDate: null,
              },
            ],
          },
        ]}
        onCardClick={vi.fn()}
      />
    );

    expect(screen.queryByRole("columnheader", { name: "Mon" })).toBeNull();
    expect(screen.getByText("No scheduled work")).toBeDefined();
    expect(screen.queryByRole("complementary", { name: "Unscheduled tasks" })).toBeNull();
  });

  it("auto-opens tray on desktop (>=1024px) when unscheduled cards exist and stays open with empty state after last card scheduled", () => {
    restoreMedia = mockMatchMedia({
      "(min-width: 768px)": true,
      "(min-width: 1024px)": true,
    });
    const baseList = MOCK_BOARD_DETAIL.lists[0];
    const baseCard = baseList.cards[0];

    const { rerender } = render(
      <BoardCalendar
        lists={[{ ...baseList, cards: [{ ...baseCard, startDate: null, dueDate: null }] }]}
        onCardClick={vi.fn()}
      />
    );

    expect(screen.getByRole("complementary", { name: "Unscheduled tasks" })).toBeDefined();

    rerender(
      <BoardCalendar
        lists={[
          {
            ...baseList,
            cards: [{ ...baseCard, startDate: "2026-12-10T00:00:00.000Z", dueDate: "2026-12-12T00:00:00.000Z" }],
          },
        ]}
        onCardClick={vi.fn()}
      />
    );

    expect(screen.getByRole("complementary", { name: "Unscheduled tasks" })).toBeDefined();
    expect(screen.getByText("All cards are scheduled!")).toBeDefined();
  });
});
