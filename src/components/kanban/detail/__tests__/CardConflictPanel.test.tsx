import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardConflictPanel } from "../CardConflictPanel";

describe("CardConflictPanel", () => {
  it("shows an editable local version beside a read-only server version", () => {
    render(
      <CardConflictPanel
        draft={{ title: "My draft", description: "My explanation" }}
        latestSnapshot={{
          title: "Latest title",
          description: "Latest explanation",
          updatedAt: "2026-12-09T10:00:00.000Z",
        }}
        isSaving={false}
        saveError={null}
        onTitleChange={vi.fn()}
        onDescriptionChange={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect((screen.getByRole("textbox", { name: "Your title" }) as HTMLInputElement).value).toBe(
      "My draft"
    );
    expect(
      (screen.getByRole("textbox", { name: "Latest server title" }) as HTMLInputElement).readOnly
    ).toBe(true);
    expect(
      (screen.getByRole("textbox", { name: "Latest server description" }) as HTMLTextAreaElement)
        .readOnly
    ).toBe(true);
  });

  it("returns both local edits to the owner and submits only when Save is clicked", () => {
    const onTitleChange = vi.fn();
    const onDescriptionChange = vi.fn();
    const onSave = vi.fn();
    render(
      <CardConflictPanel
        draft={{ title: "My draft", description: "My explanation" }}
        latestSnapshot={{
          title: "Latest title",
          description: "Latest explanation",
          updatedAt: "v2",
        }}
        isSaving={false}
        saveError={null}
        onTitleChange={onTitleChange}
        onDescriptionChange={onDescriptionChange}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Your title" }), {
      target: { value: "Edited title" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Your description" }), {
      target: { value: "Edited description" },
    });

    expect(onTitleChange).toHaveBeenCalledWith("Edited title");
    expect(onDescriptionChange).toHaveBeenCalledWith("Edited description");
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Save my version" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("disables Save while a request is in flight and shows errors without dropping the draft", () => {
    render(
      <CardConflictPanel
        draft={{ title: "Keep this title", description: "Keep this text" }}
        latestSnapshot={{ title: "Server title", description: "Server text", updatedAt: "v2" }}
        isSaving
        saveError="Could not save your changes."
        onTitleChange={vi.fn()}
        onDescriptionChange={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect((screen.getByRole("textbox", { name: "Your title" }) as HTMLInputElement).value).toBe(
      "Keep this title"
    );
    expect((screen.getByRole("button", { name: "Saving" }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(screen.getByRole("alert").textContent).toContain("Could not save your changes");
  });
});
