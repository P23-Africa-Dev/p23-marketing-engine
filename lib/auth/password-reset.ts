import { marketingRequest, MarketingApiError } from "@/lib/api/marketing-engine";
import {
  requestPasswordReset as requestSalesEnginePasswordReset,
  resetSalesEnginePassword,
  SalesEngineAuthError,
  validatePasswordResetToken as validateSalesEngineResetToken,
} from "@/lib/api/sales-engine-native-auth";
import { isMarketingAuth } from "@/lib/config/auth-provider";

/**
 * Forgot / reset password against whichever backend owns login
 * (NEXT_PUBLIC_AUTH_PROVIDER): the Marketing Engine API or the Sales Engine.
 */

export class PasswordResetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasswordResetError";
  }
}

function toResetError(err: unknown, fallback: string): PasswordResetError {
  if (err instanceof PasswordResetError) return err;
  if (err instanceof MarketingApiError || err instanceof SalesEngineAuthError) {
    return new PasswordResetError(err.message || fallback);
  }
  return new PasswordResetError(fallback);
}

export async function requestPasswordResetLink(email: string): Promise<{ message: string }> {
  try {
    if (isMarketingAuth) {
      return await marketingRequest<{ message: string }>({ method: "POST", path: "/auth/forgot-password", body: { email }, token: "" });
    }
    return await requestSalesEnginePasswordReset(email);
  } catch (err) {
    throw toResetError(err, "We couldn't send the reset link. Please try again.");
  }
}

/** Resolves when the link is valid; throws PasswordResetError otherwise. */
export async function validateResetLink(token: string, email: string): Promise<void> {
  try {
    if (isMarketingAuth) {
      const result = await marketingRequest<{ data: { valid: boolean } }>({
        path: `/auth/reset-password/${encodeURIComponent(token)}`,
        query: { email },
        token: "",
      });
      if (!result.data?.valid) {
        throw new PasswordResetError("This reset link is invalid or has expired. Please request a new one.");
      }
      return;
    }
    const result = await validateSalesEngineResetToken(token, email);
    if (result?.data && result.data.valid === false) {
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
    const response = isMarketingAuth
      ? await marketingRequest<{ message: string; data?: { redirect_path?: string } }>({ method: "POST", path: "/auth/reset-password", body: payload, token: "" })
      : await resetSalesEnginePassword(payload);
    return { message: response.message, redirectPath: response.data?.redirect_path || "/login" };
  } catch (err) {
    throw toResetError(err, "We couldn't reset your password. Please try again.");
  }
}
