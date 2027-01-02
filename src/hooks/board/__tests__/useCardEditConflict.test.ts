import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ApiError } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";
import type { KanbanCard } from "@/types";
import { MOCK_BOARD_DETAIL } from "@/mocks/data/kanban.mock";
import { useCardEditConflict } from "../useCardEditConflict";

describe("useCardEditConflict", () => {
  const card = MOCK_BOARD_DETAIL.lists[0].cards[0];

  it("keeps both local fields and exposes the newest server snapshot after a refresh", () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      ({ currentCard }) => useCardEditConflict(currentCard, onUpdate),
      { initialProps: { currentCard: card } }
    );

    act(() => {
      result.current.setTitle("My title draft");
      result.current.setDescription("My description draft");
    });
    rerender({
      currentCard: {
        ...card,
        title: "Server title",
        description: "Server description",
        updatedAt: "2026-12-09T10:00:00.000Z",
      },
    });

    expect(result.current.draft).toEqual({
      title: "My title draft",
      description: "My description draft",
    });
    expect(result.current.latestSnapshot).toEqual({
      title: "Server title",
      description: "Server description",
      updatedAt: "2026-12-09T10:00:00.000Z",
    });
    expect(result.current.isConflict).toBe(true);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("saves only the compared draft fields once with the latest OCC timestamp", async () => {
    const currentCard = {
      ...card,
      title: "Server title",
      description: "Server description",
      updatedAt: "2026-12-09T10:00:00.000Z",
    };
    const onUpdate = vi.fn().mockResolvedValue({
      ...currentCard,
      title: "Chosen title",
      description: "Chosen description",
      updatedAt: "2026-12-09T10:05:00.000Z",
    });
    const { result, rerender } = renderHook(
      ({ currentCard: latestCard }) => useCardEditConflict(latestCard, onUpdate),
      { initialProps: { currentCard: card } }
    );

    act(() => {
      result.current.setTitle("Chosen title ");
      result.current.setDescription("Chosen description");
    });
    rerender({ currentCard });
    await act(async () => result.current.save());

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith({
      title: "Chosen title",
      description: "Chosen description",
      updatedAt: "2026-12-09T10:00:00.000Z",
    });
    expect(result.current.draft.title).toBe("Chosen title");
    expect(result.current.isConflict).toBe(false);
  });

  it("keeps a dirty description draft when the title is saved", async () => {
    const initialCard: KanbanCard = {
      ...card,
      title: "Initial title",
      description: "Initial description",
      updatedAt: "2026-12-09T10:00:00.000Z",
    };
    const savedCard: KanbanCard = {
      ...initialCard,
      title: "Saved title",
      updatedAt: "2026-12-09T10:05:00.000Z",
    };
    const onUpdate = vi.fn().mockResolvedValue(savedCard);
    const { result } = renderHook(() => useCardEditConflict(initialCard, onUpdate));

    act(() => {
      result.current.setTitle("Saved title");
      result.current.setDescription("Unsaved description");
    });
    await act(async () => result.current.saveTitle());

    expect(onUpdate).toHaveBeenCalledWith({
      title: "Saved title",
      updatedAt: initialCard.updatedAt,
    });
    expect(result.current.draft).toEqual({
      title: "Saved title",
      description: "Unsaved description",
    });
    expect(result.current.latestSnapshot.description).toBe("Initial description");
    expect(result.current.isConflict).toBe(false);
  });

  it("keeps the draft and does not retry when Save returns a conflict", async () => {
    const currentCard = {
      ...card,
      title: "Server title",
      updatedAt: "2026-12-09T10:00:00.000Z",
    };
    const onUpdate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError("Card changed", "CARD_CONFLICT", 409));
    const { result, rerender } = renderHook(
      ({ currentCard: latestCard }) => useCardEditConflict(latestCard, onUpdate),
      { initialProps: { currentCard: card } }
    );

    act(() => result.current.setTitle("My title draft"));
    rerender({ currentCard });
    await act(async () => result.current.save());
    rerender({
      currentCard: {
        ...currentCard,
        title: "Newer server title",
        updatedAt: "2026-12-09T10:03:00.000Z",
      },
    });

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.draft.title).toBe("My title draft");
    expect(result.current.latestSnapshot.title).toBe("Newer server title");
    expect(result.current.latestSnapshot.updatedAt).toBe("2026-12-09T10:03:00.000Z");
    expect(result.current.isConflict).toBe(true);
  });

  it("does not erase text typed during a slow save", async () => {
    let resolveSave!: (saved: KanbanCard) => void;
    const currentCard = {
      ...card,
      title: "Server title",
      updatedAt: "2026-12-09T10:00:00.000Z",
    };
    const savedCard = {
      ...currentCard,
      title: "First draft",
      updatedAt: "2026-12-09T10:05:00.000Z",
    };
    const onUpdate = vi.fn(() => new Promise<KanbanCard>((resolve) => (resolveSave = resolve)));
    const { result, rerender } = renderHook(
      ({ cardToEdit }) => useCardEditConflict(cardToEdit, onUpdate),
      { initialProps: { cardToEdit: card } }
    );

    act(() => result.current.setTitle("First draft"));
    rerender({ cardToEdit: currentCard });
    let save!: Promise<void>;
    act(() => {
      save = result.current.save();
    });
    act(() => result.current.setTitle("New typing during save"));
    await act(async () => {
      resolveSave(savedCard);
      await save;
    });

    expect(result.current.draft.title).toBe("New typing during save");
    expect(result.current.latestSnapshot.title).toBe("First draft");
    expect(result.current.isConflict).toBe(true);
  });

  it("keeps a newer server snapshot when an older save response arrives late", async () => {
    let resolveSave!: (saved: KanbanCard) => void;
    const newerServerCard: KanbanCard = {
      ...card,
      title: "Newer server title",
      updatedAt: "2026-12-09T10:10:00.000Z",
    };
    const olderSaveResponse: KanbanCard = {
      ...card,
      title: "My saved title",
      updatedAt: "2026-12-09T10:05:00.000Z",
    };
    const onUpdate = vi.fn(() => new Promise<KanbanCard>((resolve) => (resolveSave = resolve)));
    const { result, rerender } = renderHook(
      ({ currentCard }) => useCardEditConflict(currentCard, onUpdate),
      { initialProps: { currentCard: card } }
    );

    act(() => result.current.setTitle("My saved title"));
    let save!: Promise<void>;
    act(() => {
      save = result.current.saveTitle();
    });
    rerender({ currentCard: newerServerCard });
    await act(async () => {
      resolveSave(olderSaveResponse);
      await save;
    });

    expect(result.current.latestSnapshot.title).toBe("Newer server title");
    expect(result.current.latestSnapshot.updatedAt).toBe(newerServerCard.updatedAt);
    expect(result.current.draft.title).toBe("My saved title");
    expect(result.current.isConflict).toBe(true);
  });

  it("keeps different content from a same-timestamp snapshot accepted during save", async () => {
    let resolveSave!: (saved: KanbanCard) => void;
    const newerServerCard: KanbanCard = {
      ...card,
      title: "Newer server title",
      updatedAt: "2026-12-09T10:05:00.000Z",
    };
    const saveResponse: KanbanCard = {
      ...card,
      title: "My saved title",
      updatedAt: "2026-12-09T10:05:00.000Z",
    };
    const onUpdate = vi.fn(() => new Promise<KanbanCard>((resolve) => (resolveSave = resolve)));
    const { result, rerender } = renderHook(
      ({ currentCard }) => useCardEditConflict(currentCard, onUpdate),
      { initialProps: { currentCard: card } }
    );

    act(() => result.current.setTitle("My saved title"));
    let save!: Promise<void>;
    act(() => {
      save = result.current.saveTitle();
    });
    rerender({ currentCard: newerServerCard });
    await act(async () => {
      resolveSave(saveResponse);
      await save;
    });

    expect(result.current.latestSnapshot.title).toBe("Newer server title");
    expect(result.current.latestSnapshot.updatedAt).toBe(newerServerCard.updatedAt);
    expect(result.current.draft.title).toBe("My saved title");
    expect(result.current.isConflict).toBe(true);
  });

  it("ignores a save response from the previous signed-in session", async () => {
    const sessionUser = {
      id: "user-session-1",
      email: "session@nexora.app",
      fullName: "Session User",
      avatarUrl: null,
      status: "ACTIVE" as const,
      createdAt: "2026-10-09T00:00:00.000Z",
      updatedAt: "2026-10-09T00:00:00.000Z",
    };
    useAuthStore.getState().setAuth({
      accessToken: "session-one-access",
      refreshToken: "session-one-refresh",
      expiresIn: 900,
      user: sessionUser,
    });

    let resolveSave!: (saved: KanbanCard) => void;
    const onUpdate = vi.fn(() => new Promise<KanbanCard>((resolve) => (resolveSave = resolve)));
    const { result } = renderHook(() => useCardEditConflict(card, onUpdate));
    act(() => result.current.setTitle("Old session draft"));
    let save!: Promise<void>;
    act(() => {
      save = result.current.saveTitle();
    });

    act(() => {
      useAuthStore.getState().setAuth({
        accessToken: "session-two-access",
        refreshToken: "session-two-refresh",
        expiresIn: 900,
        user: { ...sessionUser, id: "user-session-2", email: "other@nexora.app" },
      });
    });
    await act(async () => {
      resolveSave({ ...card, title: "Old session draft" });
      await save;
    });

    expect(result.current.draft.title).toBe(card.title);
    expect(result.current.latestSnapshot.title).toBe(card.title);
    expect(result.current.isConflict).toBe(false);
    expect(result.current.isSaving).toBe(false);
  });

  it("does not submit a dirty title while the auth session is changing", async () => {
    const sessionUser = {
      id: "user-session-1",
      email: "session@nexora.app",
      fullName: "Session User",
      avatarUrl: null,
      status: "ACTIVE" as const,
      createdAt: "2026-10-09T00:00:00.000Z",
      updatedAt: "2026-10-09T00:00:00.000Z",
    };
    useAuthStore.getState().setAuth({
      accessToken: "session-one-access",
      refreshToken: "session-one-refresh",
      expiresIn: 900,
      user: sessionUser,
    });
    const onUpdate = vi.fn().mockResolvedValue(card);
    const { result } = renderHook(() => useCardEditConflict(card, onUpdate));
    act(() => result.current.setTitle("Old session title draft"));
    const oldSessionSaveTitle = result.current.saveTitle;
    let save!: Promise<void>;

    act(() => {
      useAuthStore.getState().setAuth({
        accessToken: "session-two-access",
        refreshToken: "session-two-refresh",
        expiresIn: 900,
        user: { ...sessionUser, id: "user-session-2", email: "other@nexora.app" },
      });
      save = oldSessionSaveTitle();
    });
    await act(async () => save);

    expect(onUpdate).not.toHaveBeenCalled();
    expect(result.current.draft.title).toBe(card.title);
    expect(result.current.isSaving).toBe(false);
  });

  it("ignores a save response after the drawer switches to another card", async () => {
    let resolveSave!: (saved: KanbanCard) => void;
    const nextCard = { ...card, id: "another-card", title: "Other card" };
    const onUpdate = vi.fn(() => new Promise<KanbanCard>((resolve) => (resolveSave = resolve)));
    const { result, rerender } = renderHook(
      ({ currentCard }) => useCardEditConflict(currentCard, onUpdate),
      { initialProps: { currentCard: card } }
    );

    act(() => result.current.setTitle("Saved after switch"));
    rerender({
      currentCard: { ...card, title: "Server changed", updatedAt: "2026-12-09T10:00:00.000Z" },
    });
    let save!: Promise<void>;
    act(() => {
      save = result.current.save();
    });
    rerender({ currentCard: nextCard });
    await act(async () => {
      resolveSave({ ...card, title: "Saved after switch" });
      await save;
    });

    expect(result.current.draft.title).toBe("Other card");
    expect(result.current.latestSnapshot.title).toBe("Other card");
    expect(result.current.isConflict).toBe(false);
  });

  it("does not trigger a false conflict when typing continues during auto-save or its own realtime echo arrives", async () => {
    let resolveSave!: (saved: KanbanCard) => void;
    const initialCard: KanbanCard = {
      ...card,
      description: "Old desc",
      updatedAt: "2026-12-30T13:28:50.000Z",
    };
    const savedV1: KanbanCard = {
      ...initialCard,
      description: "**In đậm đúng không",
      updatedAt: "2026-12-30T13:28:58.972Z",
    };
    const onUpdate = vi.fn(() => new Promise<KanbanCard>((resolve) => (resolveSave = resolve)));
    const { result, rerender } = renderHook(
      ({ currentCard }) => useCardEditConflict(currentCard, onUpdate),
      { initialProps: { currentCard: initialCard } }
    );

    act(() => result.current.setDescription("**In đậm đúng không"));
    let save!: Promise<void>;
    act(() => {
      save = result.current.saveDescription();
    });
    // User keeps typing closing "**" while save is in flight
    act(() => result.current.setDescription("**In đậm đúng không**"));
    // Realtime echo of our own save arrives before promise resolves
    rerender({ currentCard: savedV1 });
    await act(async () => {
      resolveSave(savedV1);
      await save;
    });

    expect(result.current.isConflict).toBe(false);
    expect(result.current.draft.description).toBe("**In đậm đúng không**");
    expect(result.current.latestSnapshot.description).toBe("**In đậm đúng không");
  });
});
