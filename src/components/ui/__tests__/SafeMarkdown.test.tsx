import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SafeMarkdown } from "../SafeMarkdown";
import { isSafeHref } from "@/utils/markdown";

describe("SafeMarkdown", () => {
  it("renders internal wiki page links as clickable anchors", () => {
    render(<SafeMarkdown content="[Linked page](#wiki-page:page_123)" />);
    expect(screen.getByRole("link", { name: "Linked page" }).getAttribute("href")).toBe(
      "#wiki-page:page_123"
    );
  });

  it("renders GFM formatting including headings, tables, code blocks, and read-only checklists", () => {
    const md = [
      "## Release Notes",
      "",
      "**Bold** and `inline`",
      "",
      "- [x] Done task",
      "- [ ] Open task",
      "",
      "| Col | Val |",
      "| --- | --- |",
      "| A | 1 |",
      "",
      "```ts",
      "const x = 1;",
      "```",
    ].join("\n");

    const { container } = render(<SafeMarkdown content={md} />);
    expect(screen.getByRole("heading", { level: 2, name: "Release Notes" })).toBeDefined();
    expect(screen.getByText("Bold").tagName).toBe("STRONG");
    expect(screen.getByText("inline").tagName).toBe("CODE");
    expect(screen.getByRole("table")).toBeDefined();
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(2);
    expect((checkboxes[0] as HTMLInputElement).disabled).toBe(true);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
    expect(container.querySelector("pre code")?.textContent).toContain("const x = 1;");
  });

  it("blocks XSS payloads: strips raw HTML, scripts, and unsafe link/image protocols", () => {
    const dangerous = [
      "<script>alert(1)</script>",
      '<img src="x" onerror="alert(2)" />',
      "[Click JS](javascript:alert(3))",
      "[Click Data](data:text/html,<script>alert(4)</script>)",
      "[Safe Link](https://example.com/docs)",
      "![Bad Img](javascript:alert(5))",
    ].join("\n\n");

    const { container } = render(<SafeMarkdown content={dangerous} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("Click JS").closest("a")).toBeNull();
    expect(screen.getByText("Click Data").closest("a")).toBeNull();
    const safeLink = screen.getByRole("link", { name: "Safe Link" });
    expect(safeLink.getAttribute("href")).toBe("https://example.com/docs");
    expect(safeLink.getAttribute("target")).toBe("_blank");
    expect(safeLink.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText("[Bad Img]")).toBeDefined();
  });

  it("respects breaks prop for single newlines", () => {
    const { container: withBreaks } = render(<SafeMarkdown content={"Line 1\nLine 2"} breaks />);
    expect(withBreaks.querySelector("br")).not.toBeNull();

    const { container: withoutBreaks } = render(<SafeMarkdown content={"Line 1\nLine 2"} />);
    expect(withoutBreaks.querySelector("br")).toBeNull();
  });

  it("validates href protocols strictly", () => {
    expect(isSafeHref("https://nexora.dev")).toBe(true);
    expect(isSafeHref("http://localhost:5173")).toBe(true);
    expect(isSafeHref("mailto:team@nexora.dev")).toBe(true);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref("java\nscript:alert(1)")).toBe(false);
    expect(isSafeHref("data:text/html,hi")).toBe(false);
    expect(isSafeHref("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeHref("java\u200bscript:alert(1)")).toBe(false);
    expect(isSafeHref("/api/v1/boards/123")).toBe(false);
    expect(isSafeHref("//evil.example/phish")).toBe(false);
    expect(isSafeHref("\\\\evil.example/phish")).toBe(false);
    expect(isSafeHref("")).toBe(false);
  });

  it("renders untagged fenced code blocks with block dark styling instead of inline badge classes", () => {
    const { container } = render(<SafeMarkdown content={"```\nline 1\nline 2\n```"} />);
    const code = container.querySelector("pre code");
    expect(code).not.toBeNull();
    expect(code?.className).toContain("text-neutral-100");
    expect(code?.className).not.toContain("bg-neutral-100");
  });

  it("renders @<uuid> mentions as styled chips with self highlight, missing fallback, and skips code/spoofing", () => {
    const selfId = "11111111-1111-4111-8111-111111111111";
    const otherId = "22222222-2222-4222-8222-222222222222";
    const missingId = "99999999-9999-4999-8999-999999999999";
    const content = [
      `Ping @${selfId} and @${otherId} and @${missingId}`,
      `\`@${otherId}\``,
      `<span data-mention-id="${otherId}">@Spoof</span>`,
      `[fake](mention:${otherId})`,
    ].join("\n\n");

    const { container } = render(
      <SafeMarkdown
        content={content}
        mentionContext={{
          currentUserId: selfId,
          members: [
            { id: selfId, name: "Alice", initials: "AL" },
            { id: otherId, name: "Phan Gia Đạt", initials: "PGĐ" },
          ],
        }}
      />
    );

    const selfChip = container.querySelector(`[data-mention-id="${selfId}"]`);
    expect(selfChip?.textContent).toBe("@Alice");
    expect(selfChip?.getAttribute("data-mention-self")).toBe("true");
    expect(selfChip?.className).toContain("bg-amber-50");

    const otherChip = container.querySelector(`[data-mention-id="${otherId}"]`);
    expect(otherChip?.textContent).toBe("@Phan Gia Đạt");
    expect(otherChip?.className).toContain("bg-primary-50");

    const missingChip = container.querySelector(`[data-mention-id="${missingId}"]`);
    expect(missingChip?.textContent).toBe("@Former member");
    expect(missingChip?.getAttribute("data-mention-missing")).toBe("true");

    expect(container.querySelector("code")?.textContent).toBe(`@${otherId}`);
    expect(container.querySelectorAll(`[data-mention-id="${otherId}"]`)).toHaveLength(1);
    expect(screen.getByText("fake").closest("a")).toBeNull();
  });
});
