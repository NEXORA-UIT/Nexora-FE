import type { Page } from "@playwright/test";

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    systemRole?: string;
    status?: string;
  };
}

export interface ApiResult<T = unknown> {
  status: number;
  ok: boolean;
  body: {
    success?: boolean;
    data?: T;
    error?: {
      code?: string;
      message?: string;
      details?: unknown;
    };
  };
}

async function parseJsonSafe<T>(response: Response): Promise<ApiResult<T>["body"]> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as ApiResult<T>["body"];
  } catch {
    return { error: { code: "INVALID_JSON", message: text } };
  }
}

export async function loginWithPassword(
  backendUrl: string,
  email: string,
  password: string
): Promise<AuthSession> {
  const response = await fetch(`${backendUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await parseJsonSafe<AuthSession>(response);
  if (!response.ok || !body.data?.accessToken) {
    throw new Error(
      `Login failed for ${email}: HTTP ${response.status} (${body.error?.code ?? "UNKNOWN"})`
    );
  }
  return body.data;
}

/**
 * Injects authenticated session directly into Frontend Zustand persist storage (`nexora_auth`).
 */
export async function injectAuthSession(page: Page, session: AuthSession): Promise<void> {
  const payload = JSON.stringify({
    state: {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: session.user,
      isAuthenticated: true,
    },
    version: 0,
  });

  await page.addInitScript((serialized) => {
    window.localStorage.setItem("nexora_auth", serialized);
  }, payload);
}

export async function apiRequest<T = unknown>(
  backendUrl: string,
  method: string,
  route: string,
  options: {
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    ...(options.headers ?? {}),
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(`${backendUrl}${route}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = await parseJsonSafe<T>(response);
  return {
    status: response.status,
    ok: response.ok,
    body,
  };
}

export async function listBoardProposals(
  backendUrl: string,
  token: string,
  boardId: string,
  status?: string
) {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest<Array<{ id: string; status: string; actionType: string; messageId?: string | null }>>(
    backendUrl,
    "GET",
    `/api/v1/boards/${boardId}/ai/proposals${query}`,
    { token }
  );
}

export async function decideProposalApi(
  backendUrl: string,
  token: string,
  boardId: string,
  proposalId: string,
  input: {
    decision: "APPROVE" | "REJECT";
    editedPayload?: Record<string, unknown>;
    idempotencyKey?: string;
  }
) {
  const headers: Record<string, string> = {};
  if (input.idempotencyKey) {
    headers["Idempotency-Key"] = input.idempotencyKey;
  }
  return apiRequest<{
    proposal: { id: string; status: string; decisionResultJson?: unknown };
    result: unknown;
    idempotentReplay: boolean;
  }>(backendUrl, "POST", `/api/v1/boards/${boardId}/ai/proposals/${proposalId}/decide`, {
    token,
    headers,
    body: {
      decision: input.decision,
      ...(input.editedPayload ? { editedPayload: input.editedPayload } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    },
  });
}

export async function updateCardTitleApi(
  backendUrl: string,
  token: string,
  cardId: string,
  title: string,
  updatedAt: string
) {
  return apiRequest(backendUrl, "PATCH", `/api/v1/cards/${cardId}`, {
    token,
    body: { title, updatedAt },
  });
}

export async function getKillSwitchApi(backendUrl: string, adminToken: string) {
  return apiRequest<{ isAiDisabled: boolean; maintenanceMessage?: string | null }>(
    backendUrl,
    "GET",
    "/api/v1/system-admin/ai/kill-switch",
    { token: adminToken }
  );
}

export async function setKillSwitchApi(
  backendUrl: string,
  adminToken: string,
  isAiDisabled: boolean,
  maintenanceMessage?: string | null
) {
  return apiRequest<{ isAiDisabled: boolean; maintenanceMessage?: string | null }>(
    backendUrl,
    "PATCH",
    "/api/v1/system-admin/ai/kill-switch",
    {
      token: adminToken,
      body: {
        isAiDisabled,
        ...(maintenanceMessage !== undefined ? { maintenanceMessage } : {}),
      },
    }
  );
}
