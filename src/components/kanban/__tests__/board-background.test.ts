import { expect, it } from "vitest";
import { DEFAULT_BOARD_BACKGROUND, resolveBoardBackgroundPreset } from "../board-background";
it("uses the saved board preset and defaults for missing values", () => {
  expect(resolveBoardBackgroundPreset("coast")).toBe("coast");
  expect(resolveBoardBackgroundPreset(null)).toBe(DEFAULT_BOARD_BACKGROUND);
});
