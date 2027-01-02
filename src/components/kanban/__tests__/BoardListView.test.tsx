import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BoardListView } from "../BoardListView";
import type { KanbanList } from "@/types";

it("delegates selection of active cards and blocks changes during submission", () => {
  const lists = [
    {
      id: "l",
      name: "Shipped",
      category: "DONE",
      cards: [
        { id: "c", title: "Publish", priority: "LOW", status: "ACTIVE", dueDate: "2020-01-01" },
      ],
    },
  ] as KanbanList[];
  const select = vi.fn();
  const props = { lists, selectedIds: new Set<string>(), onCardClick: vi.fn(), onSelect: select };
  const { rerender, container } = render(<BoardListView {...props} isSubmitting={false} />);
  expect(container.querySelector(".text-rose-600")).toBeNull();
  fireEvent.click(screen.getByLabelText("Select Publish"));
  expect(select).toHaveBeenCalledWith(new Set(["c"]));
  rerender(<BoardListView {...props} isSubmitting />);
  expect((screen.getByLabelText("Select Publish") as HTMLInputElement).disabled).toBe(true);
});
