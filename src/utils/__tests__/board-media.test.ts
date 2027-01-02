import { describe, expect, it } from "vitest";
import {
  MAX_BOARD_MEDIA_SIZE_BYTES,
  isApiBoardMediaUrl,
  isExternalHttpUrl,
  stripApiV1Prefix,
  validateBoardMediaFile,
} from "../board-media";

describe("board-media utils", () => {
  it("accepts valid PNG, JPEG, and WEBP files up to 10 MB", () => {
    const png = new File(["png"], "cover.png", { type: "image/png" });
    const jpg = new File(["jpg"], "cover.jpg", { type: "image/jpeg" });
    const webp = new File(["webp"], "cover.webp", { type: "image/webp" });

    expect(validateBoardMediaFile(png)).toBeNull();
    expect(validateBoardMediaFile(jpg)).toBeNull();
    expect(validateBoardMediaFile(webp)).toBeNull();
  });

  it("explicitly rejects SVG files by MIME type or extension", () => {
    const svgMime = new File(["<svg/>"], "cover.png", { type: "image/svg+xml" });
    const svgExt = new File(["<svg/>"], "cover.svg", { type: "image/png" });

    expect(validateBoardMediaFile(svgMime)).toMatch(/SVG/i);
    expect(validateBoardMediaFile(svgExt)).toMatch(/SVG/i);
  });

  it("rejects unsupported formats, empty files, and files exceeding 10 MB", () => {
    const gif = new File(["gif"], "cover.gif", { type: "image/gif" });
    const empty = new File([], "empty.png", { type: "image/png" });
    const oversize = new File([new Uint8Array(MAX_BOARD_MEDIA_SIZE_BYTES + 1)], "big.png", {
      type: "image/png",
    });

    expect(validateBoardMediaFile(gif)).toMatch(/Unsupported/i);
    expect(validateBoardMediaFile(empty)).toMatch(/empty/i);
    expect(validateBoardMediaFile(oversize)).toMatch(/10 MB/i);
  });

  it("identifies API board media URLs and strips /api/v1 prefix", () => {
    const apiUrl = "/api/v1/boards/b-1/cover/abc123.png";
    expect(isApiBoardMediaUrl(apiUrl)).toBe(true);
    expect(isApiBoardMediaUrl("https://cdn.example.com/cover.png")).toBe(false);
    expect(stripApiV1Prefix(apiUrl)).toBe("/boards/b-1/cover/abc123.png");
    expect(stripApiV1Prefix("/boards/b-1/cover/abc123.png")).toBe("/boards/b-1/cover/abc123.png");
  });

  it("identifies external HTTP(S) URLs", () => {
    expect(isExternalHttpUrl("https://example.com/img.png")).toBe(true);
    expect(isExternalHttpUrl("http://example.com/img.png")).toBe(true);
    expect(isExternalHttpUrl("/api/v1/boards/b-1/cover/a.png")).toBe(false);
  });
});
