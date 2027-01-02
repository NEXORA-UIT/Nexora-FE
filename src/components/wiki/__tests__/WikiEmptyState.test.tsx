import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WikiEmptyState } from "../WikiEmptyState";

describe("WikiEmptyState", () => {
  it("invokes Use suggested structure and Blank page CTAs", () => {
    const onSeed = vi.fn();
    const onBlank = vi.fn();

    render(
      <WikiEmptyState
        onUseSuggestedStructure={onSeed}
        onCreateBlankPage={onBlank}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Use suggested structure/i }));
    expect(onSeed).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Blank page/i }));
    expect(onBlank).toHaveBeenCalledTimes(1);
  });
});
