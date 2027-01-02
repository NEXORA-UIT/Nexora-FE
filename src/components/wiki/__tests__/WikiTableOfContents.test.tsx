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
      { id: "kien-truc-he-thong", level: 1, text: "Kiến trúc hệ thống" },
      { id: "xac-thuc-phan-quyen", level: 2, text: "Xác thực & phân quyền" },
      { id: "token-rotation", level: 3, text: "Token rotation" },
    ]);
    expect(slugifyHeading("Kiến trúc hệ thống")).toBe("kien-truc-he-thong");
    expect(slugifyHeading("CI / CD")).toBe("ci-cd");
    expect(slugifyHeading("Triển khai dịch vụ")).toBe("trien-khai-dich-vu");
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
