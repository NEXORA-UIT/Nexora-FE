import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  MemoryRouter,
  RouterProvider,
  createMemoryRouter,
} from "react-router-dom";
import { NotFoundPage } from "../NotFoundPage";

vi.mock("@/pages/knowledge/KnowledgeBasePage", () => ({
  KnowledgeBasePage: () => <div>Knowledge Page Sentinel</div>,
}));
vi.mock("@/pages/help/HelpPage", () => ({
  HelpPage: () => <div>Help Page Sentinel</div>,
}));
vi.mock("@/pages/ai", () => ({
  AiAssistantPage: () => <div>AI Assistant Page Sentinel</div>,
}));
vi.mock("@/layouts/AppLayout", async () => {
  const { Outlet } = await import("react-router-dom");
  return { AppLayout: () => <Outlet /> };
});
vi.mock("@/components/auth", () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  PublicOnlyRoute: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  SystemAdminRoute: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

import { router } from "@/routes";

describe("NotFoundPage", () => {
  it("explains the missing page and provides working home and boards links", () => {
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: /page not found/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /go to home/i }).getAttribute("href")).toBe("/home");
    expect(screen.getByRole("link", { name: /browse boards/i }).getAttribute("href")).toBe("/boards");
  });

  it("resolves /knowledge, /help, /assistant, and unknown paths to the expected pages", async () => {
    const cases: Array<[string, RegExp]> = [
      ["/knowledge", /knowledge page sentinel/i],
      ["/help", /help page sentinel/i],
      ["/assistant", /ai assistant page sentinel/i],
      ["/does-not-exist-xyz", /page not found/i],
    ];

    for (const [entry, expectedText] of cases) {
      const memRouter = createMemoryRouter(router.routes, {
        initialEntries: [entry],
      });
      const { unmount } = render(<RouterProvider router={memRouter} />);
      expect(await screen.findByText(expectedText)).toBeTruthy();
      unmount();
    }
  });
});
