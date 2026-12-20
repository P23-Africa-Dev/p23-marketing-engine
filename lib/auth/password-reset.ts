import { marketingRequest, MarketingApiError } from "@/lib/api/marketing-engine";

/** Forgot / reset password against the Marketing Engine API. */

export class PasswordResetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasswordResetError";
  }
}

function toResetError(err: unknown, fallback: string): PasswordResetError {
  if (err instanceof PasswordResetError) return err;
  if (err instanceof MarketingApiError) {
    return new PasswordResetError(err.message || fallback);
  }
  return new PasswordResetError(fallback);
}

export async function requestPasswordResetLink(email: string): Promise<{ message: string }> {
  try {
    return await marketingRequest<{ message: string }>({ method: "POST", path: "/auth/forgot-password", body: { email }, token: "" });
  } catch (err) {
    throw toResetError(err, "We couldn't send the reset link. Please try again.");
  }
}

/** Resolves when the link is valid; throws PasswordResetError otherwise. */
export async function validateResetLink(token: string, email: string): Promise<void> {
  try {
    const result = await marketingRequest<{ data: { valid: boolean } }>({
      path: `/auth/reset-password/${encodeURIComponent(token)}`,
      query: { email },
      token: "",
    });
    if (!result.data?.valid) {
      throw new PasswordResetError("This reset link is invalid or has expired. Please request a new one.");
    }
  } catch (err) {
    throw toResetError(err, "This reset link is invalid or has expired.");
  }
}

export async function resetPassword(payload: {
  email: string;
  token: string;
  password: string;
  password_confirmation: string;
}): Promise<{ message: string; redirectPath: string }> {
  try {
    const response = await marketingRequest<{ message: string; data?: { redirect_path?: string } }>({
      method: "POST",
      path: "/auth/reset-password",
      body: payload,
      token: "",
    });
    return { message: response.message, redirectPath: response.data?.redirect_path || "/login" };
  } catch (err) {
    throw toResetError(err, "We couldn't reset your password. Please try again.");
  }
}
