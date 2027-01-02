import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CitationBadge } from "../CitationBadge";

describe("CitationBadge", () => {
  it("renders monospace keycap pill, shows hover popover with versionMismatch, and triggers onSelect", () => {
    const onSelect = vi.fn();
    render(
      <CitationBadge
        label="[S1]"
        title="Security Policy"
        snippet="Rotate JWT keys every 24 hours."
        headingAnchor="jwt-rotation"
        versionMismatch={true}
        onSelect={onSelect}
      />
    );

    const btn = screen.getByRole("button", { name: "[S1] Security Policy" });
    fireEvent.mouseEnter(btn.parentElement!);

    expect(screen.getByRole("tooltip")).toBeDefined();
    expect(screen.getByText("Security Policy")).toBeDefined();
    expect(screen.getByText("Rotate JWT keys every 24 hours.")).toBeDefined();
    expect(screen.getByText("#jwt-rotation")).toBeDefined();
    expect(screen.getByText(/Trang đã cập nhật phiên bản mới hơn/i)).toBeDefined();

    fireEvent.click(btn);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
