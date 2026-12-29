import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  workspaceLlmApi,
  type LlmProvider,
  type TestWorkspaceLlmKeyResponse,
} from "@/apis/workspace-llm.api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { getUserFacingApiError } from "@/utils/api-error-message";

interface WorkspaceLlmVaultSectionProps {
  workspaceId: string;
}

export function WorkspaceLlmVaultSection({ workspaceId }: WorkspaceLlmVaultSectionProps) {
  const queryClient = useQueryClient();
  const [provider, setProvider] = useState<LlmProvider>("deepseek");
  const [fallbackProvider, setFallbackProvider] = useState<LlmProvider | "">("");
  const [apiKey, setApiKey] = useState("");
  const [fallbackApiKey, setFallbackApiKey] = useState("");
  const [testResult, setTestResult] = useState<
    (TestWorkspaceLlmKeyResponse & { testedTarget: "primary" | "fallback" }) | null
  >(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false);

  const {
    data: config,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["workspace-llm-config", workspaceId],
    queryFn: () => workspaceLlmApi.getConfig(workspaceId),
    enabled: Boolean(workspaceId),
  });

  useEffect(() => {
    setProvider("deepseek");
    setFallbackProvider("");
    setApiKey("");
    setFallbackApiKey("");
    setTestResult(null);
    setStatusMessage(null);
    setStatusError(null);
  }, [workspaceId]);

  useEffect(() => {
    if (config) {
      setProvider(config.provider);
      setFallbackProvider(config.fallbackProvider ?? "");
    } else if (config === null) {
      setProvider("deepseek");
      setFallbackProvider("");
    }
  }, [config]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const switchingFallbackProvider =
        Boolean(config?.maskedFallbackApiKey) &&
        Boolean(fallbackProvider) &&
        fallbackProvider !== config?.fallbackProvider;
      return workspaceLlmApi.saveConfig(workspaceId, {
        provider,
        fallbackProvider: fallbackProvider || null,
        apiKey: apiKey.trim() || undefined,
        ...(fallbackProvider && fallbackApiKey.trim()
          ? { fallbackApiKey: fallbackApiKey.trim() }
          : !fallbackProvider || switchingFallbackProvider
            ? { fallbackApiKey: null }
            : {}),
      });
    },
    onSuccess: () => {
      setApiKey("");
      setFallbackApiKey("");
      setTestResult(null);
      setStatusError(null);
      setStatusMessage("BYOK LLM configuration saved securely.");
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setStatusError(getUserFacingApiError(err, "Failed to save BYOK LLM configuration."));
    },
  });

  const testMutation = useMutation({
    mutationFn: () =>
      workspaceLlmApi.testKey(workspaceId, {
        provider,
        apiKey: apiKey.trim() || undefined,
        target: "primary",
      }),
    onSuccess: (result) => {
      setStatusError(null);
      setStatusMessage(null);
      setTestResult({ ...result, testedTarget: "primary" });
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
    onError: (err) => {
      setTestResult(null);
      setStatusMessage(null);
      setStatusError(getUserFacingApiError(err, "Failed to test BYOK LLM key."));
    },
  });

  const testFallbackMutation = useMutation({
    mutationFn: () =>
      workspaceLlmApi.testKey(workspaceId, {
        provider: fallbackProvider || undefined,
        apiKey: fallbackApiKey.trim() || undefined,
        target: "fallback",
      }),
    onSuccess: (result) => {
      setStatusError(null);
      setStatusMessage(null);
      setTestResult({ ...result, testedTarget: "fallback" });
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
    onError: (err) => {
      setTestResult(null);
      setStatusMessage(null);
      setStatusError(getUserFacingApiError(err, "Failed to test fallback BYOK LLM key."));
    },
  });

  const clearFallbackMutation = useMutation({
    mutationFn: () => {
      // Persist only clearing the fallback key against already-saved providers,
      // never silently committing unsaved dropdown edits.
      const savedProvider = config?.provider ?? provider;
      const savedFallbackProvider = config?.fallbackProvider ?? null;
      return workspaceLlmApi.saveConfig(workspaceId, {
        provider: savedProvider,
        fallbackProvider: savedFallbackProvider,
        fallbackApiKey: null,
      });
    },
    onSuccess: () => {
      setFallbackApiKey("");
      setTestResult(null);
      setStatusError(null);
      setStatusMessage("Fallback API key cleared.");
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setStatusError(getUserFacingApiError(err, "Failed to clear fallback BYOK LLM key."));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => workspaceLlmApi.deleteConfig(workspaceId),
    onSuccess: () => {
      setApiKey("");
      setFallbackApiKey("");
      setFallbackProvider("");
      setTestResult(null);
      setStatusError(null);
      setStatusMessage("BYOK LLM key removed.");
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setStatusError(getUserFacingApiError(err, "Failed to remove BYOK LLM key."));
    },
  });

  const isAnyMutationPending =
    saveMutation.isPending ||
    testMutation.isPending ||
    testFallbackMutation.isPending ||
    clearFallbackMutation.isPending ||
    deleteMutation.isPending;

  const isFallbackProviderChanged =
    Boolean(config?.maskedFallbackApiKey) &&
    Boolean(fallbackProvider) &&
    fallbackProvider !== config?.fallbackProvider;

  return (
    <div className="space-y-5 rounded-xl border border-neutral-200/80 bg-white p-6 dark:border-neutral-800/80 dark:bg-neutral-950">
      <div className="flex items-start gap-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
          <KeyRound className="h-4 w-4" strokeWidth={1.75} />
        </div>
        <div>
          <h3 className="text-[15px] font-medium tracking-tight text-neutral-900 dark:text-neutral-50">
            BYOK LLM Vault
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
            Bring your own encrypted LLM API key (AES-256-GCM at rest). Stored keys are always masked.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>Global System Admin AI Kill-Switch always overrides Workspace BYOK keys.</span>
      </div>

      {isLoading ? (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">Loading LLM configuration…</p>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-red-200/80 bg-red-50/70 p-4 text-xs text-red-700 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              {getUserFacingApiError(error, "Failed to load BYOK LLM configuration.")}
            </span>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-neutral-700 dark:text-neutral-300">Primary provider</span>
            <select
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value as LlmProvider);
                setTestResult(null);
              }}
              className="h-9 w-full rounded-lg border border-neutral-200/80 bg-white px-2.5 text-xs text-neutral-800 transition-colors focus:border-neutral-400 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              <option value="deepseek">DeepSeek</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-neutral-700 dark:text-neutral-300">
              Fallback provider (429 / 5xx / timeout only)
            </span>
            <select
              value={fallbackProvider}
              onChange={(e) => {
                setFallbackProvider(e.target.value as LlmProvider | "");
                setFallbackApiKey("");
                setTestResult(null);
              }}
              className="h-9 w-full rounded-lg border border-neutral-200/80 bg-white px-2.5 text-xs text-neutral-800 transition-colors focus:border-neutral-400 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              <option value="">None</option>
              <option value="deepseek">DeepSeek</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs sm:col-span-2">
            <span className="font-medium text-neutral-700 dark:text-neutral-300">
              API key{" "}
              {config ? (
                <span className="font-mono font-normal tabular-nums text-neutral-500 dark:text-neutral-400">
                  (Current: {config.maskedApiKey}, v{config.keyVersion})
                </span>
              ) : null}
            </span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={config ? "Enter new key to rotate…" : "sk-..."}
              autoComplete="off"
              className="h-9 w-full rounded-lg border border-neutral-200/80 bg-white px-3 font-mono text-xs text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 transition-colors focus:border-neutral-400 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500"
            />
          </label>

          {fallbackProvider ? (
            <label className="space-y-1.5 text-xs sm:col-span-2">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">
                Fallback API key{" "}
                {config?.maskedFallbackApiKey && !isFallbackProviderChanged ? (
                  <span className="font-mono font-normal tabular-nums text-neutral-500 dark:text-neutral-400">
                    (Current: {config.maskedFallbackApiKey})
                  </span>
                ) : null}
              </span>
              <input
                type="password"
                value={fallbackApiKey}
                onChange={(e) => setFallbackApiKey(e.target.value)}
                placeholder={
                  config?.maskedFallbackApiKey && !isFallbackProviderChanged
                    ? "Enter new fallback key to rotate…"
                    : "Optional dedicated key for fallback provider"
                }
                autoComplete="off"
                className="h-9 w-full rounded-lg border border-neutral-200/80 bg-white px-3 font-mono text-xs text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 transition-colors focus:border-neutral-400 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500"
              />
              {isFallbackProviderChanged ? (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Saving will clear the previous fallback key because the fallback provider changed.
                </p>
              ) : null}
            </label>
          ) : null}
        </div>
      )}

      {statusError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200/80 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      ) : statusMessage ? (
        <p className="text-xs text-neutral-600 dark:text-neutral-400">{statusMessage}</p>
      ) : null}

      {testResult ? (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
            testResult.ok
              ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
              : "border-red-200/80 bg-red-50/70 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="tabular-nums">
            [{testResult.testedTarget === "fallback" ? "Fallback" : "Primary"}]{" "}
            {testResult.message} — {testResult.latencyMs}ms
          </span>
        </div>
      ) : null}

      {!isLoading && !isError ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isAnyMutationPending || (!config && !apiKey.trim())}
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? "Saving…" : "Save Key"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isAnyMutationPending || (!config && !apiKey.trim())}
            onClick={() => testMutation.mutate()}
          >
            {testMutation.isPending ? "Testing…" : "Test Key Live"}
          </Button>
          {fallbackProvider ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                isAnyMutationPending ||
                ((!config?.maskedFallbackApiKey || isFallbackProviderChanged) &&
                  !fallbackApiKey.trim())
              }
              onClick={() => testFallbackMutation.mutate()}
            >
              {testFallbackMutation.isPending ? "Testing fallback…" : "Test Fallback Key"}
            </Button>
          ) : null}
          {config?.maskedFallbackApiKey ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isAnyMutationPending}
              onClick={() => clearFallbackMutation.mutate()}
            >
              {clearFallbackMutation.isPending ? "Clearing…" : "Clear Fallback Key"}
            </Button>
          ) : null}
          {config ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-red-600 hover:bg-red-50 dark:text-red-400"
              disabled={isAnyMutationPending}
              onClick={() => setIsRemoveDialogOpen(true)}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Remove Key
            </Button>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={isRemoveDialogOpen}
        onOpenChange={setIsRemoveDialogOpen}
        title="Remove BYOK LLM key?"
        description="This deletes the stored encrypted API key for this workspace. AI requests will fall back to platform credentials unless a new key is configured."
        confirmLabel="Remove Key"
        variant="destructive"
        isLoading={deleteMutation.isPending}
        onConfirm={async () => {
          await deleteMutation.mutateAsync();
        }}
      />
    </div>
  );
}
