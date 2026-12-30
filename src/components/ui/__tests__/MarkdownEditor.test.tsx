import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MarkdownEditor } from "../MarkdownEditor";
import { applyMarkdownFormat } from "@/utils/markdown";

describe("applyMarkdownFormat", () => {
  it("wraps selection for bold, italic, code, and link", () => {
    expect(applyMarkdownFormat("hello world", 6, 11, "bold").nextValue).toBe("hello **world**");
    expect(applyMarkdownFormat("hello", 0, 5, "italic").nextValue).toBe("*hello*");
    expect(applyMarkdownFormat("foo", 0, 3, "code").nextValue).toBe("`foo`");
    expect(applyMarkdownFormat("a\nb", 0, 3, "code").nextValue).toBe("```\na\nb\n```");
    expect(applyMarkdownFormat("Docs", 0, 4, "link").nextValue).toBe("[Docs](https://)");
  });

  it("prefixes selected lines for heading, list, and checklist without duplicating prefix", () => {
    expect(applyMarkdownFormat("Title", 0, 5, "heading").nextValue).toBe("## Title");
    expect(applyMarkdownFormat("a\nb", 0, 3, "list").nextValue).toBe("- a\n- b");
    expect(applyMarkdownFormat("- [ ] done\ntodo", 0, 15, "checklist").nextValue).toBe(
      "- [ ] done\n- [ ] todo"
    );
    expect(applyMarkdownFormat("\nabc", 0, 0, "heading").nextValue).toBe("## Heading\nabc");
  });
});

describe("MarkdownEditor", () => {
  it("switches between Write and Preview tabs, invokes onSwitchToPreview, and triggers Ctrl+S", () => {
    const onSwitchToPreview = vi.fn();
    const onSaveShortcut = vi.fn();

    const Wrapper = () => {
      const [val, setVal] = React.useState("Initial");
      return (
        <MarkdownEditor
          value={val}
          onChange={setVal}
          ariaLabel="Notes"
          onSwitchToPreview={onSwitchToPreview}
          onSaveShortcut={onSaveShortcut}
        />
      );
    };

    render(<Wrapper />);
    const textarea = screen.getByLabelText("Notes") as HTMLTextAreaElement;
    textarea.setSelectionRange(0, 7);
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(textarea.value).toBe("**Initial**");

    fireEvent.keyDown(textarea, { key: "s", ctrlKey: true });
    expect(onSaveShortcut).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("tab", { name: /Preview/i }));
    expect(onSwitchToPreview).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Initial").tagName).toBe("STRONG");
  });

  it("does not trigger onContainerBlur when clicking toolbar buttons inside editor", () => {
    const onContainerBlur = vi.fn();
    render(
      <MarkdownEditor
        value="abc"
        onChange={vi.fn()}
        ariaLabel="Desc"
        onContainerBlur={onContainerBlur}
      />
    );
    const textarea = screen.getByLabelText("Desc");
    const boldBtn = screen.getByRole("button", { name: "Bold" });
    fireEvent.blur(textarea, { relatedTarget: boldBtn });
    expect(onContainerBlur).not.toHaveBeenCalled();

    fireEvent.blur(textarea, { relatedTarget: document.body });
    expect(onContainerBlur).toHaveBeenCalledTimes(1);
  });

  it("triggers onSubmitShortcut on Ctrl+Enter except during IME composition", () => {
    const onSubmitShortcut = vi.fn();
    render(
      <MarkdownEditor
        value="hello"
        onChange={vi.fn()}
        ariaLabel="Comment"
        onSubmitShortcut={onSubmitShortcut}
      />
    );
    const textarea = screen.getByLabelText("Comment");

    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true, isComposing: true });
    expect(onSubmitShortcut).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    expect(onSubmitShortcut).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("tab", { name: /Preview/i }));
    fireEvent.keyDown(screen.getByRole("tab", { name: /Preview/i }), {
      key: "Enter",
      metaKey: true,
    });
    expect(onSubmitShortcut).toHaveBeenCalledTimes(2);
  });

  it("supports @mention keyboard autocomplete, accent-insensitive filter, IME guard, and Escape stopPropagation", () => {
    const aliceId = "11111111-1111-4111-8111-111111111111";
    const datId = "22222222-2222-4222-8222-222222222222";
    const onSelectMember = vi.fn();
    const onDocumentCaptureEscape = vi.fn();
    const docCaptureListener = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        onDocumentCaptureEscape();
      }
    };
    document.addEventListener("keydown", docCaptureListener, { capture: true });

    try {
      const Wrapper = () => {
        const [val, setVal] = React.useState("");
        return (
          <MarkdownEditor
            value={val}
            onChange={setVal}
            ariaLabel="Mention editor"
            mentions={{
              currentUserId: aliceId,
              members: [
                { id: aliceId, name: "Alice", initials: "AL" },
                { id: datId, name: "Phan Gia Đạt", initials: "PGĐ" },
              ],
              onSelectMember,
            }}
            previewContent={`Hello @${datId}`}
          />
        );
      };

      render(<Wrapper />);
      const textarea = screen.getByRole("combobox", {
        name: "Mention editor",
      }) as HTMLTextAreaElement;

      fireEvent.change(textarea, { target: { value: "@da", selectionStart: 3 } });
      expect(screen.getByRole("listbox", { name: "Mention suggestions" })).toBeDefined();
      expect(screen.getByRole("option", { name: /Phan Gia Đạt/i })).toBeDefined();
      expect(screen.queryByRole("option", { name: /Alice/i })).toBeNull();

      fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });
      expect(onSelectMember).not.toHaveBeenCalled();

      fireEvent.keyDown(textarea, { key: "Escape" });
      fireEvent.keyUp(textarea, { key: "Escape" });
      expect(screen.queryByRole("listbox", { name: "Mention suggestions" })).toBeNull();
      expect(onDocumentCaptureEscape).not.toHaveBeenCalled();

      fireEvent.change(textarea, { target: { value: "@", selectionStart: 1 } });
      fireEvent.keyDown(textarea, { key: "ArrowDown" });
      fireEvent.keyDown(textarea, { key: "Enter" });
      expect(onSelectMember).toHaveBeenCalledWith(expect.objectContaining({ id: datId }));
      expect(textarea.value).toBe("@Phan Gia Đạt ");

      fireEvent.click(screen.getByRole("tab", { name: /Preview/i }));
      expect(screen.getByText("@Phan Gia Đạt")).toBeDefined();
    } finally {
      document.removeEventListener("keydown", docCaptureListener, { capture: true });
    }
  });
});
