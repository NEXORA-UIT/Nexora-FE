import { fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardDateFields } from "../CardDateFields";

describe("CardDateFields", () => {
  it("allows setting dueDate on the same calendar day as a non-midnight startDate using local end-of-day", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const startIso = "2026-12-31T08:37:24.927Z";

    const { container } = render(
      <CardDateFields
        startDate={startIso}
        dueDate={null}
        cardUpdatedAt="2026-12-31T08:37:24.927Z"
        onUpdate={onUpdate}
      />
    );

    const inputs = container.querySelectorAll('input[type="date"]');
    expect(inputs).toHaveLength(2);
    fireEvent.change(inputs[1]!, { target: { value: "2026-12-31" } });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });
    const sent = onUpdate.mock.calls[0]![0];
    expect(new Date(sent.dueDate).getTime()).toBeGreaterThanOrEqual(new Date(startIso).getTime());
    expect(sent.dueDate).toBe(new Date(2026, 11, 31, 23, 59, 59, 999).toISOString());
  });

  it("rejects dueDate strictly earlier than startDate calendar day", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <CardDateFields
        startDate="2026-12-31T08:37:24.927Z"
        dueDate={null}
        cardUpdatedAt="2026-12-31T08:37:24.927Z"
        onUpdate={onUpdate}
      />
    );

    const inputs = container.querySelectorAll('input[type="date"]');
    fireEvent.change(inputs[1]!, { target: { value: "2026-12-30" } });

    await new Promise((r) => setTimeout(r, 10));
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
