import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SkillTagsInput } from "../SkillTagsInput";

describe("SkillTagsInput", () => {
  it("adds Unicode skills via Enter and comma, trims, and rejects case-insensitive duplicates", () => {
    const onChange = vi.fn();
    render(
      <SkillTagsInput
        id="skills-input"
        value={["React"]}
        onChange={onChange}
        suggestions={["React", "TypeScript", "Kiểm thử E2E"]}
      />
    );

    const input = screen.getByRole("textbox");

    // Duplicate (case-insensitive) should NOT trigger onChange
    fireEvent.change(input, { target: { value: "  react  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/already added/i);

    // Valid Unicode skill via Enter
    fireEvent.change(input, { target: { value: "  Thiết kế UI  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(["React", "Thiết kế UI"]);

    // Valid skill via comma
    fireEvent.change(input, { target: { value: "Node.js," } });
    fireEvent.keyDown(input, { key: "," });
    expect(onChange).toHaveBeenLastCalledWith(["React", "Node.js"]);
  });

  it("adds suggested chips quickly without removing existing tags", () => {
    const onChange = vi.fn();
    render(
      <SkillTagsInput
        id="skills-input"
        value={["React"]}
        onChange={onChange}
        suggestions={["React", "TypeScript", "Prisma"]}
      />
    );

    // React is already selected so it should not appear as an addable suggestion
    expect(screen.queryByRole("button", { name: "+ React" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "+ TypeScript" }));
    expect(onChange).toHaveBeenCalledWith(["React", "TypeScript"]);
  });

  it("removes a tag when its remove button is clicked", () => {
    const onChange = vi.fn();
    render(
      <SkillTagsInput
        id="skills-input"
        value={["React", "Playwright"]}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove React" }));
    expect(onChange).toHaveBeenCalledWith(["Playwright"]);
  });

  it("enforces maxLength (60) and maxItems (30) with inline errors", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SkillTagsInput
        id="skills-input"
        value={[]}
        onChange={onChange}
      />
    );

    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "x".repeat(61) } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/60/);

    const fullList = Array.from({ length: 30 }, (_, i) => `Skill ${i + 1}`);
    rerender(
      <SkillTagsInput
        id="skills-input"
        value={fullList}
        onChange={onChange}
      />
    );

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Extra" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/30/);
  });
});
