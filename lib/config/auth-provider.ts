/**
 * Which backend the main login talks to.
 *
 *  - "sales-engine" (default): existing Sales Engine login. The Legacy
 *    workspace asks for a one-time Marketing Engine sign-in.
 *  - "marketing": the P23 Marketing Engine API (/backend) owns login.
 *    Pages that still call the Sales Engine API will need their own session.
 */
export type AuthProvider = "sales-engine" | "marketing";

export const AUTH_PROVIDER: AuthProvider =
  process.env.NEXT_PUBLIC_AUTH_PROVIDER === "marketing" ? "marketing" : "sales-engine";

export const isMarketingAuth = AUTH_PROVIDER === "marketing";
