import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/apis/client";
import { CreateBoardModal } from "../CreateBoardModal";

describe("CreateBoardModal", () => {
  it("uses an English fallback for server errors and keeps submitted Board names intact", async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new ApiError("Không thể tạo Board", "BOARD_CREATE_FAILED", 400));
    render(
      <CreateBoardModal
        isOpen
        onClose={vi.fn()}
        onSubmit={onSubmit}
        workspaceId="workspace-1"
        isSubmitting={false}
      />
    );

    fireEvent.change(screen.getByLabelText(/Board Title/i), {
      target: { value: "Lộ trình khách hàng" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Board" }));

    await waitFor(() => {
      expect(screen.getByText("Failed to create board.")).toBeTruthy();
    });
    expect(onSubmit).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      name: "Lộ trình khách hàng",
      description: "",
      templateColumns: [
        { name: "To Do", category: "TODO" },
        { name: "In Progress", category: "IN_PROGRESS" },
        { name: "Done", category: "DONE" },
      ],
    });
    expect(screen.queryByText("Không thể tạo Board")).toBeNull();
  });

  it.each([
    ["Blank", 0],
    ["Sprint Dev", 5],
    ["Review / QA", 4],
  ] as const)("submits %s in one request", async (label, count) => {
    const submit = vi.fn().mockResolvedValue(undefined);
    render(
      <CreateBoardModal
        isOpen
        workspaceId="ws"
        onClose={vi.fn()}
        onSubmit={submit}
        isSubmitting={false}
      />
    );
    fireEvent.change(screen.getByLabelText(/Board Title/i), {
      target: { value: "Template board" },
    });
    fireEvent.click(screen.getByText(label));
    fireEvent.click(screen.getByRole("button", { name: "Create Board" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][0].templateColumns).toHaveLength(count);
  });

  it("does not hardcode Core Platform in the modal description", () => {
    render(
      <CreateBoardModal
        isOpen
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        workspaceId="workspace-1"
        isSubmitting={false}
      />
    );
    expect(screen.queryByText(/Core Platform/i)).toBeNull();
  });
});
