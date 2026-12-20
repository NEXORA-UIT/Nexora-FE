import { describe, expect, it } from "vitest";
import { POSITION_STEP, computeMovedListPosition } from "../list-position";

describe("computeMovedListPosition", () => {
  const lists = [
    { id: "a", position: 1024 },
    { id: "b", position: 2048 },
    { id: "c", position: 3072 },
  ];

  it("moves a list to the start before the first column", () => {
    expect(computeMovedListPosition(lists, "b", 0)).toBe(1024 - POSITION_STEP);
    expect(computeMovedListPosition(lists, "c", 0)).toBe(1024 - POSITION_STEP);
  });

  it("moves a list to the end after the last column", () => {
    expect(computeMovedListPosition(lists, "b", 2)).toBe(3072 + POSITION_STEP);
    expect(computeMovedListPosition(lists, "a", 2)).toBe(3072 + POSITION_STEP);
  });

  it("computes the midpoint when moving between two columns", () => {
    expect(computeMovedListPosition(lists, "a", 1)).toBe((2048 + 3072) / 2);
    expect(computeMovedListPosition(lists, "c", 1)).toBe((1024 + 2048) / 2);
  });

  it("handles unsorted input lists", () => {
    const unsorted = [
      { id: "c", position: 3072 },
      { id: "a", position: 1024 },
      { id: "b", position: 2048 },
    ];
    expect(computeMovedListPosition(unsorted, "c", 1)).toBe(1536);
  });

  it("returns null when the list id is not found", () => {
    expect(computeMovedListPosition(lists, "missing", 0)).toBeNull();
  });
});
