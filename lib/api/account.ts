/**
 * Account, organisation, team and invitation calls to the Marketing Engine
 * API (/backend). The workspace is single-tenant, so no organization header
 * is sent. Sign-in itself lives in lib/api/marketing-engine.ts.
 */
import { getAuthTokenFromDocument, setAuthSession } from "@/lib/auth/session";
import { getMarketingToken, MARKETING_API_BASE_URL, setMarketingToken } from "@/lib/api/marketing-engine";

export type AccountUser = {
  id: number;
  name: string;
  email: string;
  email_verified?: boolean;
  avatar_url?: string | null;
  /** owner / admin / member. */
  organization_role?: string;
};

export type AccountOrganization = {
  id: number;
  name: string;
  slug?: string;
  country?: string | null;
  team_size?: string | null;
  purpose?: string | null;
  user_type?: string | null;
  onboarding_completed?: boolean;
  role?: string;
};

export type AccountMe = {
  user: AccountUser;
  organizations: AccountOrganization[];
  current_organization: AccountOrganization | null;
  onboarding_completed: boolean;
};

export type TeamMember = {
  id: number;
  name: string | null;
  email: string | null;
  avatar_url?: string | null;
  role: string;
  joined_at?: string | null;
};

export type TeamInvitation = {
  id: number;
  email: string;
  role: string;
  expires_at?: string | null;
  accepted_at?: string | null;
  revoked_at?: string | null;
};

export type AccountSession = {
  token: string;
  token_type: string;
  user: AccountUser;
  organization: AccountOrganization | null;
};

export class AccountApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AccountApiError";
    this.status = status;
  }
}

async function throwAccountError(response: Response): Promise<never> {
  const payload = (await response.json().catch(() => null)) as { message?: string } | null;
  throw new AccountApiError(payload?.message || `Request failed (${response.status})`, response.status);
}

/** The bearer token for account calls. */
export function getAccountToken(): string | null {
  return getMarketingToken() ?? getAuthTokenFromDocument();
}

function authHeaders(token: string, json = false): HeadersInit {
  return {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

/** Unauthenticated POST (invitation preview and acceptance). */
async function publicPost<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${MARKETING_API_BASE_URL}${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) await throwAccountError(response);
  return (await response.json()) as T;
}

async function accountRequest<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${MARKETING_API_BASE_URL}${path}`, {
    method,
    headers: authHeaders(token, body !== undefined),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) await throwAccountError(response);
  return (await response.json().catch(() => undefined)) as T;
}

export async function fetchAccount(token: string): Promise<AccountMe> {
  const payload = await accountRequest<{
    user: AccountUser;
    organizations?: AccountOrganization[];
    current_organization?: AccountOrganization | null;
    onboarding_completed?: boolean;
  }>(token, "GET", "/auth/me");
  const current = payload.current_organization ?? null;
  return {
    user: { ...payload.user, organization_role: payload.user.organization_role ?? current?.role },
    organizations: payload.organizations ?? [],
    current_organization: current,
    onboarding_completed: Boolean(payload.onboarding_completed ?? current?.onboarding_completed),
  };
}

export function changePassword(token: string, payload: {
  current_password: string;
  password: string;
  password_confirmation: string;
}): Promise<{ message: string }> {
  return accountRequest(token, "PUT", "/auth/password", payload);
}

export async function updateProfile(token: string, payload: { name?: string; avatar?: File }): Promise<AccountUser> {
  const form = new FormData();
  if (payload.name) form.set("name", payload.name);
  if (payload.avatar) form.set("avatar", payload.avatar);
  // PHP does not parse multipart bodies on PATCH, so the API takes POST.
  const response = await fetch(`${MARKETING_API_BASE_URL}/auth/me`, {
    method: "POST",
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!response.ok) await throwAccountError(response);
  const data = (await response.json()) as { user: AccountUser };
  return data.user;
}

export async function updateCurrentOrganization(token: string, payload: {
  name?: string;
  country?: string;
  team_size?: string;
  purpose?: string;
  user_type?: string;
}): Promise<AccountOrganization> {
  const data = await accountRequest<{ data: AccountOrganization }>(token, "PATCH", "/organizations/current", payload);
  return data.data;
}

export async function listOrganizationMembers(token: string): Promise<TeamMember[]> {
  const payload = await accountRequest<{ data: TeamMember[] }>(token, "GET", "/organizations/current/members");
  return payload.data ?? [];
}

export async function updateOrganizationMember(token: string, userId: number, role: string): Promise<void> {
  await accountRequest(token, "PATCH", `/organizations/current/members/${userId}`, { role });
}

export async function removeOrganizationMember(token: string, userId: number): Promise<void> {
  await accountRequest(token, "DELETE", `/organizations/current/members/${userId}`);
}

export async function listOrganizationInvitations(token: string): Promise<TeamInvitation[]> {
  const payload = await accountRequest<{ data: TeamInvitation[] }>(token, "GET", "/organizations/current/invitations");
  return payload.data ?? [];
}

export async function inviteOrganizationMember(token: string, payload: { email: string; role: "admin" | "member" }): Promise<void> {
  await accountRequest(token, "POST", "/organizations/current/invitations", payload);
}

export async function revokeOrganizationInvitation(token: string, id: number): Promise<void> {
  await accountRequest(token, "DELETE", `/organizations/current/invitations/${id}`);
}

export async function resendOrganizationInvitation(token: string, id: number): Promise<void> {
  await accountRequest(token, "POST", `/organizations/current/invitations/${id}/resend`);
}

export function previewInvitation(token: string): Promise<{
  data: { email: string; role: string; organization: { id: number; name: string } };
}> {
  return publicPost("/invitations/preview", { token });
}

/** Creates the invited user's account and signs them in. */
export async function acceptInvitation(payload: {
  token: string;
  name: string;
  password: string;
  password_confirmation: string;
}): Promise<AccountSession> {
  const session = await publicPost<AccountSession>("/invitations/accept", payload);
  setAuthSession(session.token, true);
  setMarketingToken(session.token);
  return session;
}
