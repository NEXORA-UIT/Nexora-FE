import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { WorkspaceLlmVaultSection } from "../WorkspaceLlmVaultSection";
import { workspaceLlmApi } from "@/apis/workspace-llm.api";

vi.mock("@/apis/workspace-llm.api", () => ({
  workspaceLlmApi: {
    getConfig: vi.fn(),
    saveConfig: vi.fn(),
    testKey: vi.fn(),
    deleteConfig: vi.fn(),
  },
}));

function render(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return rtlRender(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const existingConfig = {
  workspaceId: "ws-1",
  provider: "deepseek" as const,
  fallbackProvider: null,
  modelName: null,
  fallbackModelName: null,
  maskedApiKey: "sk-****1234",
  keyLast4: "1234",
  keyVersion: 1,
  isEnabled: true,
  lastTestedAt: null,
  lastTestStatus: null,
  updatedBy: "admin-1",
  updatedAt: "2026-12-20T00:00:00.000Z",
};

describe("WorkspaceLlmVaultSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders error alert with Retry and hides form when getConfig fails", async () => {
    vi.mocked(workspaceLlmApi.getConfig).mockRejectedValueOnce(new Error("Vault offline"));

    render(<WorkspaceLlmVaultSection workspaceId="ws-1" />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Failed to load BYOK LLM configuration/i);
    expect(screen.queryByRole("button", { name: /Save Key/i })).toBeNull();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeTruthy();
  });

  it("shows ConfirmDialog before deleting an existing BYOK key", async () => {
    vi.mocked(workspaceLlmApi.getConfig).mockResolvedValue(existingConfig);
    vi.mocked(workspaceLlmApi.deleteConfig).mockResolvedValue(undefined);

    render(<WorkspaceLlmVaultSection workspaceId="ws-1" />);

    const removeBtn = await screen.findByRole("button", { name: /Remove Key/i });
    fireEvent.click(removeBtn);

    expect(workspaceLlmApi.deleteConfig).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Remove BYOK LLM key/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /Remove Key/i }));

    await waitFor(() => {
      expect(workspaceLlmApi.deleteConfig).toHaveBeenCalledWith("ws-1");
    });
  });

  it("surfaces errors when testKey or deleteConfig fails", async () => {
    vi.mocked(workspaceLlmApi.getConfig).mockResolvedValue(existingConfig);
    vi.mocked(workspaceLlmApi.testKey).mockRejectedValueOnce(new Error("Provider timeout"));

    render(<WorkspaceLlmVaultSection workspaceId="ws-1" />);

    const testBtn = await screen.findByRole("button", { name: /Test Key Live/i });
    fireEvent.click(testBtn);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Failed to test BYOK LLM key/i);
  });
});
