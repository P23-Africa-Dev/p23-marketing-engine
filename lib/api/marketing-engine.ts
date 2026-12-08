/**
 * Client for the P23 Marketing Engine API (Laravel app in /backend).
 *
 * Auth: Sanctum bearer token kept in localStorage under MARKETING_TOKEN_KEY.
 * When NEXT_PUBLIC_AUTH_PROVIDER=marketing the main login writes it; otherwise
 * the Legacy workspace asks the user to connect once (see LegacyConnectGate).
 */

const DEFAULT_MARKETING_API_URL = "https://api.marketing.p23africa.com/api/v1";

export const MARKETING_API_BASE_URL = (
  process.env.NEXT_PUBLIC_MARKETING_API_URL || DEFAULT_MARKETING_API_URL
).replace(/\/+$/, "");

export const MARKETING_TOKEN_KEY = "marketing_engine_token";

/** Fired on window when the API rejects the stored token. */
export const MARKETING_UNAUTHORIZED_EVENT = "marketing-engine:unauthorized";

export function getMarketingToken(): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(MARKETING_TOKEN_KEY);
}

export function setMarketingToken(token: string) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(MARKETING_TOKEN_KEY, token);
}

export function clearMarketingToken() {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(MARKETING_TOKEN_KEY);
}

export class MarketingApiError extends Error {
  status: number;
  code: string | null;
  errors: Record<string, string[]> | null;

  constructor(message: string, status: number, code: string | null = null, errors: Record<string, string[]> | null = null) {
    super(message);
    this.name = "MarketingApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

type QueryValue = string | number | boolean | null | undefined;

export function buildQuery(params?: Record<string, QueryValue>): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

async function parseError(response: Response): Promise<MarketingApiError> {
  const payload = (await response.json().catch(() => null)) as
    | { message?: string; code?: string; errors?: Record<string, string[]> }
    | null;

  const firstFieldError = payload?.errors ? Object.values(payload.errors)[0]?.[0] : undefined;
  const message =
    firstFieldError ||
    payload?.message ||
    (response.status === 403
      ? "You do not have permission to do that."
      : `Request failed (${response.status})`);

  return new MarketingApiError(message, response.status, payload?.code ?? null, payload?.errors ?? null);
}

/**
 * JSON request with the stored (or given) token. Returns the parsed body as-is
 * (paginated endpoints need `meta`, so nothing is unwrapped here).
 */
export async function marketingRequest<T>({
  method = "GET",
  path,
  query,
  body,
  token,
  timeoutMs = 30000,
}: {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  query?: Record<string, QueryValue>;
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
}): Promise<T> {
  const authToken = token ?? getMarketingToken();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${MARKETING_API_BASE_URL}${path}${buildQuery(query)}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new MarketingApiError("The Marketing Engine took too long to respond.", 408);
    }
    throw new MarketingApiError("Could not reach the Marketing Engine API.", 0);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 401 && authToken && !token && typeof window !== "undefined") {
      window.dispatchEvent(new Event(MARKETING_UNAUTHORIZED_EVENT));
    }
    throw await parseError(response);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * Multipart POST (file uploads). Nested values use PHP-style keys,
 * e.g. translations[fr][title], booking_fields[].
 */
export async function marketingFormRequest<T>(path: string, form: FormData, timeoutMs = 120000): Promise<T> {
  const token = getMarketingToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${MARKETING_API_BASE_URL}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: form,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new MarketingApiError("The upload took too long. Please try again.", 408);
    }
    throw new MarketingApiError("Could not reach the Marketing Engine API.", 0);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 401 && token && typeof window !== "undefined") {
      window.dispatchEvent(new Event(MARKETING_UNAUTHORIZED_EVENT));
    }
    throw await parseError(response);
  }

  return (await response.json()) as T;
}

/**
 * Authenticated file download (e.g. CSV export) that saves via a temporary link.
 */
export async function marketingDownload(path: string, query?: Record<string, QueryValue>, fallbackName = "export.csv") {
  const token = getMarketingToken();
  const response = await fetch(`${MARKETING_API_BASE_URL}${path}${buildQuery(query)}`, {
    headers: { Accept: "text/csv, application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });

  if (!response.ok) throw await parseError(response);

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  const filename = match ? decodeURIComponent(match[1]) : fallbackName;

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Auth ------------------------------------------------------------------

export type MarketingUser = {
  id: number;
  name: string;
  email: string;
  email_verified: boolean;
  avatar_url: string | null;
  status: string;
  role: "admin" | "supervisor" | "staff" | null;
  roles: string[];
  organization_role: "owner" | "admin" | "member";
  last_login_at: string | null;
};

export type MarketingOrganization = {
  id: number;
  name: string;
  slug: string;
  role: string;
  onboarding_completed: boolean;
};

export type MarketingSession = {
  token: string;
  token_type: string;
  expires_at: string | null;
  user: MarketingUser;
  organization: MarketingOrganization;
};

export async function loginWithMarketingEngine(email: string, password: string): Promise<MarketingSession> {
  const session = await marketingRequest<MarketingSession>({
    method: "POST",
    path: "/auth/login",
    body: { email, password },
    token: "",
  });
  setMarketingToken(session.token);
  return session;
}

export async function fetchMarketingMe(token?: string): Promise<MarketingUser> {
  const payload = await marketingRequest<{ user: MarketingUser }>({ path: "/auth/me", token });
  return payload.user;
}

export async function logoutFromMarketingEngine(token?: string | null): Promise<void> {
  const authToken = token ?? getMarketingToken();
  if (!authToken) return;
  await marketingRequest({ method: "POST", path: "/auth/logout", token: authToken }).catch(() => undefined);
}
