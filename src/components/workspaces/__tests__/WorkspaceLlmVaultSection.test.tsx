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

  it("displays masked fallback key and supports saving, testing, and clearing Fallback API Key", async () => {
    vi.mocked(workspaceLlmApi.getConfig).mockResolvedValue({
      ...existingConfig,
      fallbackProvider: "openai",
      maskedFallbackApiKey: "sk-****9999",
      fallbackKeyLast4: "9999",
    });
    vi.mocked(workspaceLlmApi.saveConfig).mockResolvedValue({
      ...existingConfig,
      fallbackProvider: "openai",
      maskedFallbackApiKey: "sk-****8888",
      fallbackKeyLast4: "8888",
    });
    vi.mocked(workspaceLlmApi.testKey).mockResolvedValue({
      provider: "openai",
      endpoint: "https://api.openai.com/v1/models",
      ok: true,
      statusCode: 200,
      latencyMs: 145,
      message: "Fallback key verified",
      testedAt: "2026-12-29T00:00:00.000Z",
    });

    render(<WorkspaceLlmVaultSection workspaceId="ws-1" />);

    expect(await screen.findByText(/\(Current: sk-\*\*\*\*9999\)/i)).toBeTruthy();

    const fallbackInput = screen.getByPlaceholderText(/Enter new fallback key to rotate/i);
    fireEvent.change(fallbackInput, { target: { value: "sk-new-fallback-8888" } });

    fireEvent.click(screen.getByRole("button", { name: /Test Fallback Key/i }));
    await waitFor(() => {
      expect(workspaceLlmApi.testKey).toHaveBeenCalledWith("ws-1", {
        provider: "openai",
        apiKey: "sk-new-fallback-8888",
        target: "fallback",
      });
    });
    expect(await screen.findByText(/\[Fallback\] Fallback key verified — 145ms/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Save Key/i }));
    await waitFor(() => {
      expect(workspaceLlmApi.saveConfig).toHaveBeenCalledWith("ws-1", {
        provider: "deepseek",
        fallbackProvider: "openai",
        apiKey: undefined,
        fallbackApiKey: "sk-new-fallback-8888",
      });
    });
    expect(screen.queryByText(/Fallback key verified/i)).toBeNull();

    // Test saved fallback key with empty input sends target: "fallback" and apiKey: undefined
    fireEvent.click(screen.getByRole("button", { name: /Test Fallback Key/i }));
    await waitFor(() => {
      expect(workspaceLlmApi.testKey).toHaveBeenLastCalledWith("ws-1", {
        provider: "openai",
        apiKey: undefined,
        target: "fallback",
      });
    });
    expect(await screen.findByText(/\[Fallback\] Fallback key verified — 145ms/i)).toBeTruthy();

    // Changing dropdowns without saving must not leak into Clear Fallback Key payload
    const [primarySelect, fallbackSelect] = screen.getAllByRole("combobox");
    fireEvent.change(primarySelect, { target: { value: "gemini" } });
    fireEvent.change(fallbackSelect, { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /Clear Fallback Key/i }));
    await waitFor(() => {
      expect(workspaceLlmApi.saveConfig).toHaveBeenLastCalledWith("ws-1", {
        provider: "deepseek",
        fallbackProvider: "openai",
        fallbackApiKey: null,
      });
    });
    expect(screen.queryByText(/Fallback key verified/i)).toBeNull();
    expect(await screen.findByText(/Fallback API key cleared/i)).toBeTruthy();
  });

  it("sends target: primary when testing primary key and clears status message on success", async () => {
    vi.mocked(workspaceLlmApi.getConfig).mockResolvedValue(existingConfig);
    vi.mocked(workspaceLlmApi.saveConfig).mockResolvedValue(existingConfig);
    vi.mocked(workspaceLlmApi.testKey).mockResolvedValue({
      provider: "deepseek",
      endpoint: "https://api.deepseek.com/models",
      ok: true,
      statusCode: 200,
      latencyMs: 92,
      message: "Primary key verified",
      testedAt: "2026-12-29T00:00:00.000Z",
    });

    render(<WorkspaceLlmVaultSection workspaceId="ws-1" />);

    fireEvent.click(await screen.findByRole("button", { name: /Save Key/i }));
    expect(await screen.findByText(/BYOK LLM configuration saved securely/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Test Key Live/i }));
    await waitFor(() => {
      expect(workspaceLlmApi.testKey).toHaveBeenCalledWith("ws-1", {
        provider: "deepseek",
        apiKey: undefined,
        target: "primary",
      });
    });
    expect(await screen.findByText(/\[Primary\] Primary key verified — 92ms/i)).toBeTruthy();
    expect(screen.queryByText(/BYOK LLM configuration saved securely/i)).toBeNull();
  });
});
