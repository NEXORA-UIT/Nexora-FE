import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/apis/client";
import { EditBoardModal } from "../EditBoardModal";

describe("EditBoardModal", () => {
  it("does not render when isOpen is false", () => {
    const { container } = render(
      <EditBoardModal
        isOpen={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialName="Core Sprint"
        initialDescription="Sprint tracking"
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders with initial board name and description when isOpen is true", () => {
    render(
      <EditBoardModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialName="Core Sprint"
        initialDescription="Sprint tracking"
      />
    );

    const nameInput = screen.getByLabelText(/Board Name/i) as HTMLInputElement;
    const descInput = screen.getByLabelText(/Description/i) as HTMLTextAreaElement;

    expect(nameInput.value).toBe("Core Sprint");
    expect(descInput.value).toBe("Sprint tracking");
  });

  it("submits valid updated name and trimmed description, and closes on success", async () => {
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockResolvedValueOnce(undefined);

    render(
      <EditBoardModal
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
        initialName="Old Name"
        initialDescription="Old Description"
      />
    );

    const nameInput = screen.getByLabelText(/Board Name/i);
    const descInput = screen.getByLabelText(/Description/i);

    fireEvent.change(nameInput, { target: { value: "New Board Name" } });
    fireEvent.change(descInput, { target: { value: "New detailed description" } });

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "New Board Name",
        description: "New detailed description",
      });
    });

    expect(onClose).toHaveBeenCalled();
  });

  it("normalizes empty or whitespace description to null", async () => {
    const onSubmit = vi.fn().mockResolvedValueOnce(undefined);
    const onClose = vi.fn();

    render(
      <EditBoardModal
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
        initialName="Old Name"
        initialDescription="Existing Description"
      />
    );

    const descInput = screen.getByLabelText(/Description/i);
    fireEvent.change(descInput, { target: { value: "    " } });

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Old Name",
        description: null,
      });
    });

    expect(onClose).toHaveBeenCalled();
  });

  it("rejects submission when board name is empty or only whitespace", async () => {
    const onSubmit = vi.fn();

    render(
      <EditBoardModal isOpen={true} onClose={vi.fn()} onSubmit={onSubmit} initialName="Old Name" />
    );

    const nameInput = screen.getByLabelText(/Board Name/i);
    fireEvent.change(nameInput, { target: { value: "   " } });

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    expect(screen.getByText(/Please provide a board name/i)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects submission when board name exceeds 120 characters", async () => {
    const onSubmit = vi.fn();

    render(
      <EditBoardModal isOpen={true} onClose={vi.fn()} onSubmit={onSubmit} initialName="Old Name" />
    );

    const nameInput = screen.getByLabelText(/Board Name/i);
    fireEvent.change(nameInput, { target: { value: "a".repeat(121) } });

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    expect(screen.getByText(/Board name must not exceed 120 characters/i)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects submission when description exceeds 2000 characters", async () => {
    const onSubmit = vi.fn();

    render(
      <EditBoardModal isOpen={true} onClose={vi.fn()} onSubmit={onSubmit} initialName="Old Name" />
    );

    const descInput = screen.getByLabelText(/Description/i);
    fireEvent.change(descInput, { target: { value: "a".repeat(2001) } });

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    expect(screen.getByText(/Description must not exceed 2000 characters/i)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("retains input values and displays error message without closing dialog when onSubmit fails", async () => {
    const onClose = vi.fn();
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError("This workspace is frozen and cannot be modified.", "WORKSPACE_FROZEN", 403)
      );

    render(
      <EditBoardModal
        isOpen={true}
        onClose={onClose}
        onSubmit={onSubmit}
        initialName="Current Name"
        initialDescription="Current Description"
      />
    );

    const nameInput = screen.getByLabelText(/Board Name/i) as HTMLInputElement;
    const descInput = screen.getByLabelText(/Description/i) as HTMLTextAreaElement;

    fireEvent.change(nameInput, { target: { value: "Attempted Name" } });
    fireEvent.change(descInput, { target: { value: "Attempted Description" } });

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(screen.getByText(/This workspace is frozen and cannot be modified/i)).toBeTruthy();
    });

    // Inputs must NOT be lost or reset on error
    expect(nameInput.value).toBe("Attempted Name");
    expect(descInput.value).toBe("Attempted Description");
    // Modal must NOT close on failure
    expect(onClose).not.toHaveBeenCalled();
  });

  it("resets inputs to new initial values when isOpen toggles to true", () => {
    const { rerender } = render(
      <EditBoardModal
        isOpen={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialName="Board 1"
        initialDescription="Desc 1"
      />
    );

    rerender(
      <EditBoardModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialName="Board 2"
        initialDescription="Desc 2"
      />
    );

    const nameInput = screen.getByLabelText(/Board Name/i) as HTMLInputElement;
    const descInput = screen.getByLabelText(/Description/i) as HTMLTextAreaElement;

    expect(nameInput.value).toBe("Board 2");
    expect(descInput.value).toBe("Desc 2");
  });

  it("uploads valid cover image, rejects SVG/oversize client-side, surfaces 415, and removes cover", async () => {
    const onUploadCover = vi
      .fn()
      .mockResolvedValueOnce("https://cdn.example.com/cover.png")
      .mockRejectedValueOnce(new ApiError("Unsupported media type", "UNSUPPORTED_MEDIA_TYPE", 415));
    const onDeleteCover = vi.fn().mockResolvedValueOnce(undefined);

    render(
      <EditBoardModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialName="Board Cover Test"
        initialDescription=""
        onUploadCover={onUploadCover}
        onDeleteCover={onDeleteCover}
      />
    );

    const fileInput = screen.getByLabelText("Upload board cover") as HTMLInputElement;

    // Reject SVG client-side
    const svgFile = new File(["<svg/>"], "bad.svg", { type: "image/svg+xml" });
    fireEvent.change(fileInput, { target: { files: [svgFile] } });
    expect(screen.getByRole("alert").textContent).toMatch(/SVG/i);
    expect(onUploadCover).not.toHaveBeenCalled();

    // Reject >10 MB client-side
    const bigFile = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "huge.png", {
      type: "image/png",
    });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(screen.getByRole("alert").textContent).toMatch(/10 MB/i);
    expect(onUploadCover).not.toHaveBeenCalled();

    // Accept valid PNG
    const validFile = new File(["png"], "cover.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(onUploadCover).toHaveBeenCalledWith(validFile);
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Remove Cover/i })).toBeTruthy();
    });

    // Surface 415 server error on spoofed file
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/Unsupported image format/i);
    });

    // Remove cover
    fireEvent.click(screen.getByRole("button", { name: /Remove Cover/i }));
    await waitFor(() => {
      expect(onDeleteCover).toHaveBeenCalled();
    });
  });

  it("preserves unsaved name and description edits when initialCoverUrl updates while open", () => {
    const { rerender } = render(
      <EditBoardModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialName="Original Name"
        initialDescription="Original Description"
        initialCoverUrl={null}
        onUploadCover={vi.fn()}
        onDeleteCover={vi.fn()}
      />
    );

    const nameInput = screen.getByLabelText(/Board Name/i) as HTMLInputElement;
    const descInput = screen.getByLabelText(/Description/i) as HTMLTextAreaElement;

    fireEvent.change(nameInput, { target: { value: "Unsaved Name" } });
    fireEvent.change(descInput, { target: { value: "Unsaved Description" } });

    rerender(
      <EditBoardModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        initialName="Original Name"
        initialDescription="Original Description"
        initialCoverUrl="https://cdn.example.com/new-cover.png"
        onUploadCover={vi.fn()}
        onDeleteCover={vi.fn()}
      />
    );

    expect(nameInput.value).toBe("Unsaved Name");
    expect(descInput.value).toBe("Unsaved Description");
    expect(screen.getByRole("button", { name: /Remove Cover/i })).toBeTruthy();
  });
  it("blocks Escape close while submitting and closes via Escape when idle", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );
    const onClose = vi.fn();

    render(
      <EditBoardModal isOpen={true} onClose={onClose} onSubmit={onSubmit} initialName="Board A" />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("data-state")).toBe("open");

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.submit(dialog.querySelector("form")!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    resolveSubmit();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    // When idle, Escape closes the Radix dialog.
    onClose.mockClear();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it("blocks dismissal while uploading the cover", async () => {
  const close = vi.fn();
  const upload = vi.fn(() => new Promise<string>(() => {}));
  render(
    <EditBoardModal
      isOpen
      onClose={close}
      onSubmit={vi.fn()}
      initialName="Test"
      initialDescription=""
      onUploadCover={upload}
    />
  );
  fireEvent.change(screen.getByLabelText("Upload board cover"), {
    target: { files: [new File(["ok"], "pic.png", { type: "image/png" })] },
  });
  expect(upload).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.keyDown(document, { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
});
