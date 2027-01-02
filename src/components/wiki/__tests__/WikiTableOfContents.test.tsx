import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { extractHeadings, slugifyHeading } from "../wiki-headings";
import { WikiTableOfContents } from "../WikiTableOfContents";

describe("WikiTableOfContents", () => {
  it("extracts Vietnamese headings and skips fenced code blocks", () => {
    const md = [
      "# Kiến trúc hệ thống",
      "```md",
      "## Not a heading",
      "```",
      "## Xác thực & phân quyền",
      "### Token rotation",
    ].join("\n");

    const headings = extractHeadings(md);
    expect(headings).toEqual([
      { id: "kiến-trúc-hệ-thống", level: 1, text: "Kiến trúc hệ thống" },
      { id: "xác-thực-phân-quyền", level: 2, text: "Xác thực & phân quyền" },
      { id: "token-rotation", level: 3, text: "Token rotation" },
    ]);
    expect(slugifyHeading("Kiến trúc hệ thống")).toBe("kiến-trúc-hệ-thống");
  });

  it("renders On this page outline and invokes onSelectHeading on click", () => {
    const onSelect = vi.fn();
    render(
      <WikiTableOfContents
        markdown={"## Overview\n### API Design"}
        activeAnchor="overview"
        onSelectHeading={onSelect}
      />
    );

    expect(screen.getByText("On this page")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "API Design" }));
    expect(onSelect).toHaveBeenCalledWith("api-design");
  });
});
