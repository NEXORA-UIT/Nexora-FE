import { beforeEach, describe, expect, it, vi } from "vitest";
import { cardApi, boardApi, listApi } from "@/apis";
import { ApiError } from "@/apis/client";
import type { Board, KanbanCard, KanbanList } from "@/types";
import { verifyNotificationTarget } from "../notification-target";
vi.mock("@/apis", () => ({
  cardApi: { getCardById: vi.fn() },
  boardApi: { getBoard: vi.fn() },
  listApi: { getBoardLists: vi.fn() },
}));
const card = (x: Partial<KanbanCard> = {}): KanbanCard => ({
  id: "c1",
  boardId: "b1",
  listId: "l1",
  code: "CARD-001",
  title: "Card",
  priority: "MEDIUM",
  position: 0,
  status: "ACTIVE",
  assignees: [],
  labels: [],
  tasksCount: 0,
  completedTasksCount: 0,
  createdAt: "",
  updatedAt: "",
  ...x,
});
const board = (x: Partial<Board> = {}): Board => ({
  id: "b1",
  workspaceId: "w1",
  name: "Board",
  title: "Board",
  status: "active",
  createdAt: "",
  updatedAt: "",
  ...x,
});
const list = (x: Partial<KanbanList> = {}): KanbanList => ({
  id: "l1",
  boardId: "b1",
  name: "List",
  category: "TODO",
  position: 0,
  status: "ACTIVE",
  cards: [],
  createdAt: "",
  updatedAt: "",
  ...x,
});
const input = { cardId: "c1", boardId: "old-board" };
const active = { kind: "active", cardId: "c1", boardId: "b1", listId: "l1" };
describe("notification target verification", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(cardApi.getCardById).mockResolvedValue(card());
    vi.mocked(boardApi.getBoard).mockResolvedValue(board());
    vi.mocked(listApi.getBoardLists).mockResolvedValue([list()]);
  });
  it("returns none without reading targets", async () => {
    expect(await verifyNotificationTarget({ cardId: null, boardId: null })).toEqual({
      kind: "none",
    });
    expect(boardApi.getBoard).not.toHaveBeenCalled();
    expect(cardApi.getCardById).not.toHaveBeenCalled();
  });
  it("returns canonical boardId AND listId, with Card first and complete parent read", async () => {
    expect(await verifyNotificationTarget(input)).toEqual(active);
    expect(cardApi.getCardById).toHaveBeenCalledWith("c1");
    expect(boardApi.getBoard).toHaveBeenCalledWith("b1");
    expect(listApi.getBoardLists).toHaveBeenCalledWith("b1", { includeArchived: true });
    expect(vi.mocked(cardApi.getCardById).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(boardApi.getBoard).mock.invocationCallOrder[0]
    );
  });
  it.each(["active", "archived"] as const)("verifies Board-only %s", async (status) => {
    vi.mocked(boardApi.getBoard).mockResolvedValue(board({ status }));
    expect(await verifyNotificationTarget({ cardId: null, boardId: "b1" })).toEqual(
      status === "active"
        ? { kind: "active", boardId: "b1", cardId: null, listId: null }
        : { kind: "unavailable", reason: "archived" }
    );
    expect(cardApi.getCardById).not.toHaveBeenCalled();
    expect(listApi.getBoardLists).not.toHaveBeenCalled();
  });
  it.each(["card", "board", "list"])("rejects matched archived %s", async (entity) => {
    if (entity === "card")
      vi.mocked(cardApi.getCardById).mockResolvedValue(card({ status: "ARCHIVED" }));
    if (entity === "board")
      vi.mocked(boardApi.getBoard).mockResolvedValue(board({ status: "archived" }));
    if (entity === "list")
      vi.mocked(listApi.getBoardLists).mockResolvedValue([list({ status: "ARCHIVED" })]);
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "unavailable",
      reason: "archived",
    });
  });
  it.each([
    [403, { kind: "unavailable", reason: "not-found-or-denied" }],
    [404, { kind: "unavailable", reason: "not-found-or-denied" }],
    [0, { kind: "retryable", reason: "transport", status: 0 }],
    [408, { kind: "retryable", reason: "transport", status: 408 }],
    [500, { kind: "retryable", reason: "transport", status: 500 }],
    [503, { kind: "retryable", reason: "transport", status: 503 }],
    [400, { kind: "retryable", reason: "verification-error", status: 400 }],
    [401, { kind: "retryable", reason: "verification-error", status: 401 }],
    [429, { kind: "retryable", reason: "verification-error", status: 429 }],
    [600, { kind: "retryable", reason: "verification-error", status: 600 }],
  ] as const)("classifies HTTP %i without automatic HTTP retry", async (status, expected) => {
    vi.mocked(cardApi.getCardById).mockRejectedValue(new ApiError("fixture", "FIXTURE", status));
    expect(await verifyNotificationTarget(input)).toEqual(expected);
    expect(cardApi.getCardById).toHaveBeenCalledTimes(1);
  });
  it.each(["board", "list"])("classifies parent %s denial and transient error", async (entity) => {
    const mock =
      entity === "board" ? vi.mocked(boardApi.getBoard) : vi.mocked(listApi.getBoardLists);
    mock.mockRejectedValueOnce(new ApiError("denied", "DENIED", 404));
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "unavailable",
      reason: "not-found-or-denied",
    });
    mock.mockRejectedValueOnce(new ApiError("offline", "NETWORK_ERROR", 0));
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "retryable",
      reason: "transport",
      status: 0,
    });
  });
  it("retry_reloads_card_before_new_board_and_parent", async () => {
    const order: string[] = [];
    vi.mocked(cardApi.getCardById)
      .mockImplementationOnce(async () => {
        order.push("card1");
        return card();
      })
      .mockImplementationOnce(async () => {
        order.push("card2");
        return card({ boardId: "b2", listId: "l2" });
      });
    vi.mocked(boardApi.getBoard).mockImplementation(async (id) => {
      order.push(`board:${id}`);
      return board({ id });
    });
    vi.mocked(listApi.getBoardLists)
      .mockImplementationOnce(async () => {
        order.push("lists:b1");
        throw new ApiError("offline", "NETWORK", 0);
      })
      .mockImplementationOnce(async () => {
        order.push("lists:b2");
        return [list({ id: "l2", boardId: "b2" })];
      });
    expect((await verifyNotificationTarget(input)).kind).toBe("retryable");
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "active",
      boardId: "b2",
      cardId: "c1",
      listId: "l2",
    });
    expect(order).toEqual(["card1", "board:b1", "lists:b1", "card2", "board:b2", "lists:b2"]);
    expect(listApi.getBoardLists).toHaveBeenLastCalledWith("b2", { includeArchived: true });
  });
  it("rechecks same-Board movement and the new archived parent", async () => {
    vi.mocked(listApi.getBoardLists)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([list({ id: "l2", status: "ARCHIVED" })]);
    vi.mocked(cardApi.getCardById)
      .mockResolvedValueOnce(card())
      .mockResolvedValueOnce(card({ listId: "l2" }));
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "unavailable",
      reason: "archived",
    });
    expect(cardApi.getCardById).toHaveBeenCalledTimes(2);
  });
  it("requires two coherent complete reads for stable missing-parent", async () => {
    vi.mocked(listApi.getBoardLists).mockResolvedValue([]);
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "unavailable",
      reason: "missing-parent",
    });
    expect(cardApi.getCardById).toHaveBeenCalledTimes(2);
    expect(listApi.getBoardLists).toHaveBeenCalledTimes(2);
  });
  it("bounds changing missing parents as retryable", async () => {
    vi.mocked(listApi.getBoardLists).mockResolvedValue([]);
    vi.mocked(cardApi.getCardById)
      .mockResolvedValueOnce(card())
      .mockResolvedValueOnce(card({ listId: "l2" }));
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "retryable",
      reason: "inconsistent-data",
    });
    expect(cardApi.getCardById).toHaveBeenCalledTimes(2);
  });
  it.each([
    "card-id",
    "card-parent",
    "board-id",
    "list-owner",
    "other-owner",
    "duplicate",
    "shape",
    "status",
  ])("bounds inconsistent %s without trusting archive", async (variant) => {
    if (variant === "card-id")
      vi.mocked(cardApi.getCardById).mockResolvedValue(card({ id: "wrong", status: "ARCHIVED" }));
    if (variant === "card-parent")
      vi.mocked(cardApi.getCardById).mockResolvedValue(card({ listId: "" }));
    if (variant === "board-id")
      vi.mocked(boardApi.getBoard).mockResolvedValue(board({ id: "wrong", status: "archived" }));
    if (variant === "list-owner")
      vi.mocked(listApi.getBoardLists).mockResolvedValue([
        list({ boardId: "wrong", status: "ARCHIVED" }),
      ]);
    if (variant === "other-owner")
      vi.mocked(listApi.getBoardLists).mockResolvedValue([
        list(),
        list({ id: "l2", boardId: "wrong" }),
      ]);
    if (variant === "duplicate")
      vi.mocked(listApi.getBoardLists).mockResolvedValue([list(), list({ status: "ARCHIVED" })]);
    if (variant === "shape")
      vi.mocked(listApi.getBoardLists).mockResolvedValue(null as unknown as KanbanList[]);
    if (variant === "status")
      vi.mocked(cardApi.getCardById).mockResolvedValue(
        card({ status: "unknown" as KanbanCard["status"] })
      );
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "retryable",
      reason: "inconsistent-data",
    });
    expect(cardApi.getCardById).toHaveBeenCalledTimes(2);
  });
  it("succeeds with a coherent second chain", async () => {
    vi.mocked(boardApi.getBoard)
      .mockResolvedValueOnce(board({ id: "wrong" }))
      .mockResolvedValueOnce(board());
    expect(await verifyNotificationTarget(input)).toEqual(active);
    expect(cardApi.getCardById).toHaveBeenCalledTimes(2);
  });
  it("bounds Board-only wrong ID", async () => {
    vi.mocked(boardApi.getBoard).mockResolvedValue(board({ id: "wrong", status: "archived" }));
    expect(await verifyNotificationTarget({ cardId: null, boardId: "b1" })).toEqual({
      kind: "retryable",
      reason: "inconsistent-data",
    });
    expect(boardApi.getBoard).toHaveBeenCalledTimes(2);
  });
  it("cancels before dependent reads and stale error classification", async () => {
    let current = true;
    vi.mocked(cardApi.getCardById).mockImplementationOnce(async () => {
      current = false;
      return card();
    });
    expect(await verifyNotificationTarget(input, { isCurrent: () => current })).toEqual({
      kind: "cancelled",
    });
    expect(boardApi.getBoard).not.toHaveBeenCalled();
    current = true;
    vi.mocked(cardApi.getCardById).mockImplementationOnce(async () => {
      current = false;
      throw new ApiError("old", "DENIED", 404);
    });
    expect(await verifyNotificationTarget(input, { isCurrent: () => current })).toEqual({
      kind: "cancelled",
    });
  });
  it("keeps unknown failures retryable without invented status", async () => {
    vi.mocked(cardApi.getCardById).mockRejectedValue(new Error("fixture"));
    expect(await verifyNotificationTarget(input)).toEqual({
      kind: "retryable",
      reason: "verification-error",
    });
  });
});
