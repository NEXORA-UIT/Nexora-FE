import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  workspaceLlmApi,
  type LlmProvider,
  type TestWorkspaceLlmKeyResponse,
} from "@/apis/workspace-llm.api";
import { Button } from "@/components/ui/button";

interface WorkspaceLlmVaultSectionProps {
  workspaceId: string;
}

export function WorkspaceLlmVaultSection({ workspaceId }: WorkspaceLlmVaultSectionProps) {
  const queryClient = useQueryClient();
  const [provider, setProvider] = useState<LlmProvider>("deepseek");
  const [fallbackProvider, setFallbackProvider] = useState<LlmProvider | "">("");
  const [apiKey, setApiKey] = useState("");
  const [testResult, setTestResult] = useState<TestWorkspaceLlmKeyResponse | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const { data: config, isLoading } = useQuery({
    queryKey: ["workspace-llm-config", workspaceId],
    queryFn: () => workspaceLlmApi.getConfig(workspaceId),
    enabled: Boolean(workspaceId),
  });

  useEffect(() => {
    if (config) {
      setProvider(config.provider);
      setFallbackProvider(config.fallbackProvider ?? "");
    }
  }, [config]);

  const saveMutation = useMutation({
    mutationFn: () =>
      workspaceLlmApi.saveConfig(workspaceId, {
        provider,
        fallbackProvider: fallbackProvider || null,
        apiKey: apiKey.trim() || undefined,
      }),
    onSuccess: () => {
      setApiKey("");
      setStatusMessage("BYOK LLM configuration saved securely.");
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
    onError: () => {
      setStatusMessage("Failed to save BYOK LLM configuration.");
    },
  });

  const testMutation = useMutation({
    mutationFn: () =>
      workspaceLlmApi.testKey(workspaceId, {
        provider,
        apiKey: apiKey.trim() || undefined,
      }),
    onSuccess: (result) => {
      setTestResult(result);
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => workspaceLlmApi.deleteConfig(workspaceId),
    onSuccess: () => {
      setApiKey("");
      setTestResult(null);
      setStatusMessage("BYOK LLM key removed.");
      void queryClient.invalidateQueries({ queryKey: ["workspace-llm-config", workspaceId] });
    },
  });

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start gap-2.5">
        <KeyRound className="mt-0.5 h-5 w-5 text-indigo-600 dark:text-indigo-400" />
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            BYOK LLM Vault
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Bring your own encrypted LLM API key (AES-256-GCM at rest). Stored keys are always masked.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>Global System Admin AI Kill-Switch always overrides Workspace BYOK keys.</span>
      </div>

      {isLoading ? (
        <p className="text-xs text-slate-500">Loading LLM configuration…</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Primary Provider</span>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as LlmProvider)}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="deepseek">DeepSeek</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Fallback Provider (429 / 5xx / timeout only)
            </span>
            <select
              value={fallbackProvider}
              onChange={(e) => setFallbackProvider(e.target.value as LlmProvider | "")}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">None</option>
              <option value="deepseek">DeepSeek</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>

          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              API Key{" "}
              {config ? (
                <span className="font-normal text-slate-500">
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
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        </div>
      )}

      {statusMessage ? (
        <p className="text-xs text-slate-600 dark:text-slate-300">{statusMessage}</p>
      ) : null}

      {testResult ? (
        <div
          className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
            testResult.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>
            {testResult.message} — {testResult.latencyMs}ms
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={saveMutation.isPending || (!config && !apiKey.trim())}
          onClick={() => saveMutation.mutate()}
        >
          {saveMutation.isPending ? "Saving…" : "Save Key"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={testMutation.isPending || (!config && !apiKey.trim())}
          onClick={() => testMutation.mutate()}
        >
          {testMutation.isPending ? "Testing…" : "Test Key Live"}
        </Button>
        {config ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-red-600 hover:bg-red-50 dark:text-red-400"
            disabled={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate()}
          >
            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
            Remove Key
          </Button>
        ) : null}
      </div>
    </div>
  );
}
