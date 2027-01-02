import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { CommandPalette } from "../CommandPalette";

it("opens only on an unhandled shortcut outside of editable fields and dialogs", () => {
  const change = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <input aria-label="editor" />
        <CommandPalette open={false} onOpenChange={change} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const key = { key: "k", ctrlKey: true };
  fireEvent.keyDown(screen.getByLabelText("editor"), key);
  fireEvent.keyDown(window, { ...key, shiftKey: true });
  const dialog = document.createElement("dialog");
  dialog.open = true;
  document.body.append(dialog);
  fireEvent.keyDown(window, key);
  dialog.remove();
  expect(change).not.toHaveBeenCalled();
  fireEvent.keyDown(window, key);
  expect(change).toHaveBeenCalledWith(true);
});
