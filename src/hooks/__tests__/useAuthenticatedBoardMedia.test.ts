import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { boardApi } from "@/apis/board.api";
import { useAuthenticatedBoardMedia } from "../useAuthenticatedBoardMedia";

describe("useAuthenticatedBoardMedia", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:mock-object-url");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it("returns null when url is empty", () => {
    const { result } = renderHook(() => useAuthenticatedBoardMedia(null));
    expect(result.current).toEqual({ resolvedUrl: null, isLoading: false, hasError: false });
  });

  it("returns external URLs directly without calling fetchBoardMediaBlob", () => {
    const spy = vi.spyOn(boardApi, "fetchBoardMediaBlob");
    const { result } = renderHook(() =>
      useAuthenticatedBoardMedia("https://cdn.example.com/cover.png")
    );
    expect(result.current).toEqual({
      resolvedUrl: "https://cdn.example.com/cover.png",
      isLoading: false,
      hasError: false,
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it("fetches authenticated API board media as blob and revokes object URL on unmount", async () => {
    const mockBlob = new Blob(["binary"], { type: "image/png" });
    const spy = vi.spyOn(boardApi, "fetchBoardMediaBlob").mockResolvedValueOnce(mockBlob);

    const { result, unmount } = renderHook(() =>
      useAuthenticatedBoardMedia("/api/v1/boards/board-1/cover/key-1.png")
    );

    await waitFor(() => {
      expect(result.current.resolvedUrl).toBe("blob:mock-object-url");
    });

    expect(spy).toHaveBeenCalledWith("/api/v1/boards/board-1/cover/key-1.png", expect.any(AbortSignal));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.hasError).toBe(false);

    unmount();
    expect(spy.mock.calls[0][1]?.aborted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-object-url");
  });

  it("falls back with hasError=true when blob fetch fails", async () => {
    vi.spyOn(boardApi, "fetchBoardMediaBlob").mockRejectedValueOnce(new Error("401"));

    const { result } = renderHook(() =>
      useAuthenticatedBoardMedia("/api/v1/boards/board-1/background/key-2.webp")
    );

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });

    expect(result.current.resolvedUrl).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });
});
