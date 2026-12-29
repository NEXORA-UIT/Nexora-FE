import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { SecurityIncidentsCard } from "../SecurityIncidentsCard";
import { AiUsageCostCard } from "../AiUsageCostCard";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { systemAdminApi } from "@/apis/system-admin.api";

vi.mock("@/apis/system-admin.api", () => ({
  systemAdminApi: {
    listSecurityIncidents: vi.fn(),
    approveIncidentBypass: vi.fn(),
    revokeIncidentBypass: vi.fn(),
    getAiUsageSummary: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function renderWithQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return rtlRender(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("SecurityIncidentsCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders error alert with Retry button when query fails", async () => {
    vi.mocked(systemAdminApi.listSecurityIncidents).mockRejectedValueOnce(new Error("500"));

    renderWithQuery(<SecurityIncidentsCard />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Failed to load security incidents/i);
    expect(screen.getByRole("button", { name: /Retry/i })).toBeTruthy();
  });

  it("supports pagination controls across pages", async () => {
    vi.mocked(systemAdminApi.listSecurityIncidents)
      .mockResolvedValueOnce({
        items: [
          {
            id: "inc-1",
            userId: null,
            user: null,
            workspaceId: null,
            boardId: null,
            incidentType: "PROMPT_INJECTION",
            severity: "HIGH",
            actionTaken: "BLOCKED",
            summary: "Page 1 incident",
            isSynthetic: false,
            createdAt: "2026-12-20T00:00:00.000Z",
          },
        ],
        total: 25,
        page: 1,
        limit: 20,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: "inc-21",
            userId: null,
            user: null,
            workspaceId: null,
            boardId: null,
            incidentType: "OUTPUT_DLP",
            severity: "MEDIUM",
            actionTaken: "REDACTED",
            summary: "Page 2 incident",
            isSynthetic: false,
            createdAt: "2026-12-20T00:01:00.000Z",
          },
        ],
        total: 25,
        page: 2,
        limit: 20,
      });

    renderWithQuery(<SecurityIncidentsCard />);

    expect(await screen.findByText("Page 1 incident")).toBeTruthy();
    expect(screen.getByText(/25 incidents · Page 1 of 2/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Next/i }));

    expect(await screen.findByText("Page 2 incident")).toBeTruthy();
    expect(systemAdminApi.listSecurityIncidents).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, limit: 20 })
    );
  });
});

describe("AiUsageCostCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders error state with Retry instead of staying stuck on loading", async () => {
    vi.mocked(systemAdminApi.getAiUsageSummary).mockRejectedValueOnce(new Error("Down"));

    renderWithQuery(<AiUsageCostCard />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Failed to load AI usage metrics/i);
    expect(screen.queryByText(/Loading usage metrics/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeTruthy();
  });

  it("renders estimated request badges with tooltip and legend when estimatedRequestCount > 0", async () => {
    vi.mocked(systemAdminApi.getAiUsageSummary).mockResolvedValueOnce({
      last24h: {
        totalPromptTokens: 1200,
        totalCompletionTokens: 800,
        totalEstimatedCostUsd: 0.0125,
        requestCount: 10,
        estimatedRequestCount: 3,
        byProvider: [],
      },
      last7d: {
        totalPromptTokens: 5000,
        totalCompletionTokens: 3000,
        totalEstimatedCostUsd: 0.045,
        requestCount: 42,
        estimatedRequestCount: 7,
        byProvider: [],
      },
    });

    renderWithQuery(<AiUsageCostCard />);

    const badge24h = await screen.findByText(/Includes 3 estimated/i);
    const badge7d = screen.getByText(/Includes 7 estimated/i);
    expect(badge24h.getAttribute("title")).toMatch(/estimated/i);
    expect(badge7d.getAttribute("title")).toMatch(/estimated/i);
    expect(
      screen.getByText(/Estimated requests use fallback token estimation/i)
    ).toBeTruthy();
  });

  it("hides estimated request badges and legend when estimatedRequestCount is 0 or undefined", async () => {
    vi.mocked(systemAdminApi.getAiUsageSummary).mockResolvedValueOnce({
      last24h: {
        totalPromptTokens: 1000,
        totalCompletionTokens: 500,
        totalEstimatedCostUsd: 0.01,
        requestCount: 8,
        estimatedRequestCount: 0,
        byProvider: [],
      },
      last7d: {
        totalPromptTokens: 4000,
        totalCompletionTokens: 2000,
        totalEstimatedCostUsd: 0.04,
        requestCount: 30,
        byProvider: [],
      },
    });

    renderWithQuery(<AiUsageCostCard />);

    expect(await screen.findByText("8")).toBeTruthy();
    expect(screen.queryByText(/Includes \d+ estimated/i)).toBeNull();
    expect(
      screen.queryByText(/Estimated requests use fallback token estimation/i)
    ).toBeNull();
  });
});

describe("AdminSidebar mobile drawer", () => {
  it("renders as an accessible dialog and closes on Escape key", async () => {
    const onCloseMobile = vi.fn();
    rtlRender(
      <MemoryRouter>
        <AdminSidebar mobileOpen onCloseMobile={onCloseMobile} />
      </MemoryRouter>
    );

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeTruthy();

    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });

    await waitFor(() => {
      expect(onCloseMobile).toHaveBeenCalled();
    });
  });
});
