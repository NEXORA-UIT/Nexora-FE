import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { NotFoundPage } from "../NotFoundPage";
import { router } from "@/routes";

interface RouteShape {
  path?: string;
  element?: React.ReactElement;
  children?: RouteShape[];
}

function findRoute(path: string, routes: RouteShape[] = router.routes as RouteShape[]): RouteShape | undefined {
  for (const route of routes) {
    if (route.path === path) return route;
    const nested = route.children && findRoute(path, route.children);
    if (nested) return nested;
  }
  return undefined;
}

describe("NotFoundPage", () => {
  it("explains the missing page and provides working home and boards links", () => {
    render(<MemoryRouter><NotFoundPage /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: /page not found/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /go to home/i }).getAttribute("href")).toBe("/home");
    expect(screen.getByRole("link", { name: /browse boards/i }).getAttribute("href")).toBe("/boards");
  });

  it("routes Knowledge, Help, and AI Assistant to their lazy-loaded pages, and catches unknown paths", () => {
    for (const path of ["/knowledge", "/help", "/assistant", "*"]) {
      const route = findRoute(path);
      expect(route?.element?.type).toBe(React.Suspense);
    }
  });
});
