import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { SystemAdminPage } from "../SystemAdminPage";
import { systemAdminApi } from "@/apis/system-admin.api";
import { workspaceLlmApi } from "@/apis/workspace-llm.api";
import { useAuthStore } from "@/stores/auth.store";

function render(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return rtlRender(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
  );
}

vi.mock("@/apis/system-admin.api", () => ({
  systemAdminApi: {
    getAiKillSwitch: vi.fn(),
    setAiKillSwitch: vi.fn(),
    getSecurityOverview: vi.fn(),
    panicRevokeTokens: vi.fn(),
    listSecurityIncidents: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
    approveIncidentBypass: vi.fn(),
    revokeIncidentBypass: vi.fn(),
    listAuditLogs: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
    getAiUsageSummary: vi.fn().mockResolvedValue({
      last24h: { totalPromptTokens: 0, totalCompletionTokens: 0, totalEstimatedCostUsd: 0, requestCount: 0, byProvider: [] },
      last7d: { totalPromptTokens: 0, totalCompletionTokens: 0, totalEstimatedCostUsd: 0, requestCount: 0, byProvider: [] },
    }),
    listUsers: vi.fn(),
    updateUserStatus: vi.fn(),
    listWorkspaces: vi.fn(),
    updateWorkspaceFreeze: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const adminUser = {
  id: "admin-1",
  email: "admin@nexora.dev",
  fullName: "System Admin",
  avatarUrl: null,
  systemRole: "SYSTEM_ADMIN" as const,
  status: "ACTIVE" as const,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const memberUser = {
  id: "user-2",
  email: "member@nexora.dev",
  fullName: "Regular Member",
  avatarUrl: null,
  systemRole: "USER" as const,
  status: "ACTIVE" as const,
  createdAt: "2026-01-05T00:00:00.000Z",
  updatedAt: "2026-01-05T00:00:00.000Z",
};

const lockedUser = {
  id: "user-3",
  email: "locked@nexora.dev",
  fullName: "Locked Account",
  avatarUrl: null,
  systemRole: "USER" as const,
  status: "LOCKED" as const,
  createdAt: "2026-01-06T00:00:00.000Z",
  updatedAt: "2026-01-06T00:00:00.000Z",
};

const activeWorkspace = {
  id: "ws-1",
  name: "Core Platform",
  description: "Main engineering workspace",
  domainCategory: "Software Engineering",
  isFrozen: false,
  archivedAt: null,
  memberCount: 8,
  boardCount: 3,
  createdAt: "2026-01-02T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const frozenWorkspace = {
  id: "ws-2",
  name: "Suspended Workspace",
  description: null,
  domainCategory: "Operations",
  isFrozen: true,
  archivedAt: null,
  memberCount: 2,
  boardCount: 1,
  createdAt: "2026-01-03T00:00:00.000Z",
  updatedAt: "2026-01-03T00:00:00.000Z",
};

describe("SystemAdminPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      accessToken: "token",
      refreshToken: "refresh",
      isAuthenticated: true,
      user: adminUser,
    });

    vi.mocked(systemAdminApi.getAiKillSwitch).mockResolvedValue({
      isAiDisabled: false,
      maintenanceMessage: null,
      updatedBy: null,
      updatedAt: "2026-12-19T10:00:00.000Z",
    });

    vi.mocked(systemAdminApi.getSecurityOverview).mockResolvedValue({
      firewall: {
        configured: true,
        reachable: true,
        metrics: {
          blockedInjections: 12,
          redactedSecrets: 4,
          canaryAlerts: 1,
          totalScans: 148,
        },
      },
      vault: {
        provider: "local-aes-256-gcm",
        healthy: true,
        configured: true,
      },
      gateway: {
        litellmConfigured: true,
        promptFirewallConfigured: true,
      },
      tokens: {
        activeGithubConnections: 3,
        activeOAuthAccounts: 5,
      },
    });

    vi.mocked(systemAdminApi.listUsers).mockResolvedValue({
      items: [adminUser, memberUser, lockedUser],
      total: 3,
      page: 1,
      limit: 20,
    });

    vi.mocked(systemAdminApi.listWorkspaces).mockResolvedValue({
      items: [activeWorkspace, frozenWorkspace],
      total: 2,
      page: 1,
      limit: 20,
    });
  });

  it("renders kill-switch status, users table, and workspaces table", async () => {
    render(<SystemAdminPage />);

    expect((await screen.findByTestId("ai-kill-switch-badge")).textContent).toBe("ACTIVE");
    expect(await screen.findByText("Regular Member")).toBeTruthy();
    expect(screen.getByText("Locked Account")).toBeTruthy();
    expect(await screen.findByText("Core Platform")).toBeTruthy();
    expect(screen.getByText("Suspended Workspace")).toBeTruthy();

    // Admin cannot lock their own account
    const selfRow = screen.getByText("admin@nexora.dev").closest("tr");
    expect(selfRow).not.toBeNull();
    expect(
      (within(selfRow!).getByRole("button", { name: /lock/i }) as HTMLButtonElement).disabled
    ).toBe(true);
  });

  it("toggles AI kill-switch after confirming in Radix ConfirmDialog", async () => {
    vi.mocked(systemAdminApi.setAiKillSwitch).mockResolvedValue({
      isAiDisabled: true,
      maintenanceMessage: "Billing incident",
      updatedBy: adminUser.id,
      updatedAt: "2026-12-19T12:00:00.000Z",
    });

    render(<SystemAdminPage />);

    expect((await screen.findByTestId("ai-kill-switch-badge")).textContent).toBe("ACTIVE");

    fireEvent.change(screen.getByLabelText(/maintenance notice/i), {
      target: { value: "Billing incident" },
    });
    fireEvent.click(screen.getByRole("button", { name: /disable ai services/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/disable all ai services/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /^disable ai$/i }));

    await waitFor(() => {
      expect(systemAdminApi.setAiKillSwitch).toHaveBeenCalledWith({
        isAiDisabled: true,
        maintenanceMessage: "Billing incident",
      });
    });

    expect((await screen.findByTestId("ai-kill-switch-badge")).textContent).toBe("DISABLED");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("locks a user account after confirming in ConfirmDialog", async () => {
    vi.mocked(systemAdminApi.updateUserStatus).mockResolvedValue({
      ...memberUser,
      status: "LOCKED",
      updatedAt: "2026-12-19T12:05:00.000Z",
    });

    render(<SystemAdminPage />);

    const memberRow = (await screen.findByText("member@nexora.dev")).closest("tr");
    expect(memberRow).not.toBeNull();
    fireEvent.click(within(memberRow!).getByRole("button", { name: /^lock$/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/lock regular member/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /lock user/i }));

    await waitFor(() => {
      expect(systemAdminApi.updateUserStatus).toHaveBeenCalledWith("user-2", {
        status: "LOCKED",
      });
    });

    expect(within(memberRow!).getByText("LOCKED")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("freezes and unfreezes workspaces via ConfirmDialog", async () => {
    vi.mocked(systemAdminApi.updateWorkspaceFreeze).mockResolvedValue({
      id: "ws-1",
      name: "Core Platform",
      isFrozen: true,
      archivedAt: null,
      updatedAt: "2026-12-19T12:10:00.000Z",
    });

    render(<SystemAdminPage />);

    const wsRow = (await screen.findByText("Core Platform")).closest("tr");
    expect(wsRow).not.toBeNull();
    expect(within(wsRow!).getByText("Active")).toBeTruthy();

    fireEvent.click(within(wsRow!).getByRole("button", { name: /^freeze$/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/freeze workspace "core platform"/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /freeze workspace/i }));

    await waitFor(() => {
      expect(systemAdminApi.updateWorkspaceFreeze).toHaveBeenCalledWith("ws-1", {
        isFrozen: true,
      });
    });

    expect(within(wsRow!).getByText("Frozen")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("shows error alerts and allows retrying when API calls fail", async () => {
    vi.mocked(systemAdminApi.getAiKillSwitch).mockRejectedValueOnce(new Error("Service unavailable"));

    render(<SystemAdminPage />);

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /failed to load ai kill-switch status/i
    );

    fireEvent.click(screen.getByRole("button", { name: /^retry$/i }));
    expect((await screen.findByTestId("ai-kill-switch-badge")).textContent).toBe("ACTIVE");
  });

  it("renders Security & Vault (SOC) telemetry, vault, and gateway badges", async () => {
    render(<SystemAdminPage />);

    expect((await screen.findByTestId("firewall-status-badge")).textContent).toBe(
      "Firewall Online"
    );
    expect(screen.getByTestId("vault-provider-badge").textContent).toBe(
      "Local AES-256-GCM"
    );
    expect(screen.getByTestId("vault-configured-badge").textContent).toBe(
      "Vault: Configured"
    );
    expect(screen.getByTestId("vault-health-badge").textContent).toBe(
      "Vault: Healthy"
    );
    expect(screen.getByTestId("gateway-litellm-badge").textContent).toBe(
      "LiteLLM: Configured"
    );
    expect(screen.getByTestId("gateway-firewall-badge").textContent).toBe(
      "Gateway Firewall: Configured"
    );
    expect(screen.getByTestId("soc-blocked-injections").textContent).toBe("12");
    expect(screen.getByTestId("soc-redacted-secrets").textContent).toBe("4");
    expect(screen.getByTestId("soc-canary-alerts").textContent).toBe("1");
    expect(screen.getByTestId("soc-total-scans").textContent).toBe("148");
    expect(screen.getByTestId("soc-github-tokens").textContent).toBe("3");
    expect(screen.getByTestId("soc-oauth-tokens").textContent).toBe("5");
  });

  it("displays Not Configured badge and em-dashes when firewall is not configured", async () => {
    vi.mocked(systemAdminApi.getSecurityOverview).mockResolvedValueOnce({
      firewall: {
        configured: false,
        reachable: false,
        metrics: null,
      },
      vault: {
        provider: "local-aes-256-gcm",
        healthy: false,
        configured: false,
      },
      gateway: {
        litellmConfigured: false,
        promptFirewallConfigured: false,
      },
      tokens: {
        activeGithubConnections: 2,
        activeOAuthAccounts: 1,
      },
    });

    render(<SystemAdminPage />);

    expect((await screen.findByTestId("firewall-status-badge")).textContent).toBe(
      "Not Configured"
    );
    expect(screen.getByTestId("soc-blocked-injections").textContent).toBe("—");
    expect(screen.getByTestId("soc-redacted-secrets").textContent).toBe("—");
    expect(screen.getByTestId("soc-canary-alerts").textContent).toBe("—");
    expect(screen.getByTestId("soc-total-scans").textContent).toBe("—");
    expect(screen.getByTestId("vault-configured-badge").textContent).toBe(
      "Vault: Not Configured"
    );
    expect(screen.getByTestId("vault-health-badge").textContent).toBe(
      "Vault: Unhealthy"
    );
    expect(screen.getByTestId("gateway-litellm-badge").textContent).toBe(
      "LiteLLM: Not Configured"
    );
    expect(screen.getByTestId("gateway-firewall-badge").textContent).toBe(
      "Gateway Firewall: Not Configured"
    );
    expect(screen.getByTestId("soc-github-tokens").textContent).toBe("2");
    expect(screen.getByTestId("soc-oauth-tokens").textContent).toBe("1");
  });

  it("requires typing REVOKE_ALL before confirming panic revoke", async () => {
    vi.mocked(systemAdminApi.panicRevokeTokens).mockResolvedValue({
      revokedGithubTokens: 3,
      revokedOAuthTokens: 5,
      revokedAt: "2026-12-20T04:00:00.000Z",
    });

    render(<SystemAdminPage />);

    await screen.findByTestId("firewall-status-badge");

    fireEvent.click(
      screen.getByRole("button", { name: /panic revoke all integration tokens/i })
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/revoke all integration tokens/i)).toBeTruthy();

    const confirmButton = within(dialog).getByRole("button", {
      name: /revoke all tokens/i,
    }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);

    const input = within(dialog).getByTestId("panic-revoke-confirm-input");
    fireEvent.change(input, { target: { value: "WRONG" } });
    expect(confirmButton.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "REVOKE_ALL" } });
    expect(confirmButton.disabled).toBe(false);

    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(systemAdminApi.panicRevokeTokens).toHaveBeenCalledWith("REVOKE_ALL");
    });
  });

  it("renders system audit logs table on the audit-logs section instead of security incidents", async () => {
    vi.mocked(systemAdminApi.listAuditLogs).mockResolvedValueOnce({
      items: [
        {
          id: "audit-1",
          actor: {
            id: "admin-1",
            email: "admin@nexora.dev",
            fullName: "System Admin",
          },
          action: "USER_LOCK",
          targetType: "USER",
          targetId: "user-2",
          details: { reason: "Suspicious activity" },
          createdAt: "2026-12-20T07:30:00.000Z",
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    });

    render(<SystemAdminPage section="audit-logs" />);

    expect(await screen.findByText("USER_LOCK")).toBeTruthy();
    expect(screen.getByText("System Admin")).toBeTruthy();
    expect(screen.getByText("admin@nexora.dev")).toBeTruthy();
    expect(screen.getByText("USER:user-2")).toBeTruthy();
    expect(screen.getByText('{"reason":"Suspicious activity"}')).toBeTruthy();
    expect(screen.getByRole("region", { name: /system audit logs/i })).toBeTruthy();
    expect(systemAdminApi.listAuditLogs).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      q: undefined,
      action: undefined,
    });
  });

  it("approves a 15-minute false-positive bypass via ConfirmDialog", async () => {
    const blockedIncident = {
      id: "inc-1",
      userId: memberUser.id,
      user: {
        id: memberUser.id,
        email: memberUser.email,
        fullName: memberUser.fullName,
        status: "ACTIVE" as const,
      },
      workspaceId: "ws-1",
      boardId: null,
      incidentType: "PROMPT_INJECTION",
      severity: "HIGH",
      actionTaken: "BLOCKED",
      summary: "False positive prompt injection detection",
      isSynthetic: false,
      promptHash: "abc123hash",
      bypassApprovedAt: null,
      bypassExpiresAt: null,
      bypassApprovedBy: null,
      createdAt: "2026-12-20T08:00:00.000Z",
    };

    vi.mocked(systemAdminApi.listSecurityIncidents).mockResolvedValueOnce({
      items: [blockedIncident],
      total: 1,
      page: 1,
      limit: 20,
    });
    vi.mocked(systemAdminApi.approveIncidentBypass).mockResolvedValueOnce({
      ...blockedIncident,
      bypassApprovedAt: new Date().toISOString(),
      bypassExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      bypassApprovedBy: adminUser.id,
    });

    render(<SystemAdminPage section="security" />);

    const approveButton = await screen.findByRole("button", { name: /approve bypass/i });
    fireEvent.click(approveButton);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/approve 15-minute false-positive bypass/i)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: /^approve bypass$/i }));

    await waitFor(() => {
      expect(systemAdminApi.approveIncidentBypass).toHaveBeenCalledWith("inc-1", {
        ttlMinutes: 15,
      });
    });
  });

  it("shows Bypass active badge with expiry time and allows revoking", async () => {
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const activeBypassIncident = {
      id: "inc-2",
      userId: memberUser.id,
      user: {
        id: memberUser.id,
        email: memberUser.email,
        fullName: memberUser.fullName,
        status: "ACTIVE" as const,
      },
      workspaceId: "ws-1",
      boardId: null,
      incidentType: "PROMPT_INJECTION",
      severity: "HIGH",
      actionTaken: "BLOCKED",
      summary: "Previously approved false positive",
      isSynthetic: false,
      promptHash: "def456hash",
      bypassApprovedAt: new Date().toISOString(),
      bypassExpiresAt: expiresAt,
      bypassApprovedBy: adminUser.id,
      createdAt: "2026-12-20T08:05:00.000Z",
    };

    vi.mocked(systemAdminApi.listSecurityIncidents).mockResolvedValueOnce({
      items: [activeBypassIncident],
      total: 1,
      page: 1,
      limit: 20,
    });
    vi.mocked(systemAdminApi.revokeIncidentBypass).mockResolvedValueOnce({
      ...activeBypassIncident,
      bypassExpiresAt: null,
    });

    render(<SystemAdminPage section="security" />);

    expect(await screen.findByText(/bypass active/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /approve bypass/i })).toBeNull();

    const revokeButton = screen.getByRole("button", { name: /^revoke$/i });
    fireEvent.click(revokeButton);

    await waitFor(() => {
      expect(systemAdminApi.revokeIncidentBypass).toHaveBeenCalledWith("inc-2");
    });
  });

  it("loads BYOK workspaces with limit 20, shows inline error alert on failure, and retries", async () => {
    vi.mocked(systemAdminApi.listWorkspaces)
      .mockRejectedValueOnce(new Error("Gateway timeout"))
      .mockResolvedValueOnce({
        items: [activeWorkspace, frozenWorkspace],
        total: 2,
        page: 1,
        limit: 20,
      });

    render(<SystemAdminPage section="ai-usage" />);

    await waitFor(() => {
      expect(systemAdminApi.listWorkspaces).toHaveBeenCalledWith({
        q: "",
        page: 1,
        limit: 20,
      });
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/failed to load workspaces for byok configuration/i);
    expect(
      screen.getByRole("option", { name: /unable to load workspaces/i }),
    ).toBeTruthy();

    fireEvent.click(within(alert).getByRole("button", { name: /^retry$/i }));

    await waitFor(() => {
      expect(systemAdminApi.listWorkspaces).toHaveBeenCalledTimes(2);
    });

    const select = screen.getByLabelText(/select workspace for byok llm configuration/i);
    expect(within(select).getByRole("option", { name: "Core Platform" })).toBeTruthy();
  });

  it("shows truncation notice when total BYOK workspaces exceed page limit", async () => {
    vi.mocked(systemAdminApi.listWorkspaces).mockResolvedValueOnce({
      items: [activeWorkspace, frozenWorkspace],
      total: 42,
      page: 1,
      limit: 20,
    });

    render(<SystemAdminPage section="ai-usage" />);

    expect(
      await screen.findByText(/showing 2 of 42 workspaces — refine search to narrow results/i),
    ).toBeTruthy();
  });

  it("keeps BYOK select and vault workspaceId synchronized across A -> B -> empty -> A+B searches", async () => {
    const getConfigSpy = vi
      .spyOn(workspaceLlmApi, "getConfig")
      .mockResolvedValue(null);
    const testKeySpy = vi.spyOn(workspaceLlmApi, "testKey").mockResolvedValue({
      provider: "gemini",
      endpoint: "https://generativelanguage.googleapis.com/v1beta/models",
      ok: true,
      statusCode: 200,
      latencyMs: 50,
      message: "OK",
      testedAt: "2026-12-29T00:00:00.000Z",
    });

    vi.mocked(systemAdminApi.listWorkspaces).mockImplementation(async (params) => {
      const q = params?.q;
      if (q === "only-b") {
        return { items: [frozenWorkspace], total: 1, page: 1, limit: 20 };
      }
      if (q === "empty") {
        return { items: [], total: 0, page: 1, limit: 20 };
      }
      if (q === "both") {
        return { items: [activeWorkspace, frozenWorkspace], total: 2, page: 1, limit: 20 };
      }
      return { items: [activeWorkspace], total: 1, page: 1, limit: 20 };
    });

    try {
      render(<SystemAdminPage section="ai-usage" />);

      const select = (await screen.findByLabelText(
        /select workspace for byok llm configuration/i,
      )) as HTMLSelectElement;
      await waitFor(() => {
        expect(select.value).toBe("ws-1");
        expect(getConfigSpy).toHaveBeenCalledWith("ws-1");
      });

      const filterInput = screen.getByLabelText(/filter byok workspaces/i);

      // Transition A -> only B: select and vault must both switch to ws-2
      fireEvent.change(filterInput, { target: { value: "only-b" } });
      await waitFor(() => {
        expect(select.value).toBe("ws-2");
        expect(getConfigSpy).toHaveBeenCalledWith("ws-2");
      });

      const apiKeyInput = await screen.findByLabelText(/api key/i);
      fireEvent.change(apiKeyInput, { target: { value: "AIzaTestKey12345678" } });
      fireEvent.click(screen.getByRole("button", { name: /test key/i }));
      await waitFor(() => {
        expect(testKeySpy).toHaveBeenCalledWith("ws-2", {
          target: "primary",
          provider: "deepseek",
          apiKey: "AIzaTestKey12345678",
        });
      });

      // Transition B -> empty: vault must be hidden (no stale writes possible)
      fireEvent.change(filterInput, { target: { value: "empty" } });
      await waitFor(() => {
        expect(select.value).toBe("");
        expect(screen.queryByRole("button", { name: /save key/i })).toBeNull();
      });

      // Transition empty -> both (ws-1, ws-2), select ws-2, keep ws-2 when still present
      fireEvent.change(filterInput, { target: { value: "both" } });
      await waitFor(() => {
        expect(select.value).toBe("ws-1");
      });
      fireEvent.change(select, { target: { value: "ws-2" } });
      await waitFor(() => {
        expect(select.value).toBe("ws-2");
      });
      fireEvent.click(screen.getByRole("button", { name: /^refresh$/i }));
      await waitFor(() => {
        expect(select.value).toBe("ws-2");
      });
    } finally {
      getConfigSpy.mockRestore();
      testKeySpy.mockRestore();
    }
  });
});
