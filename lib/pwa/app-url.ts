/**
 * Public URL of the app, used for install QR codes.
 * Set NEXT_PUBLIC_APP_URL in Vercel once the production domain is known;
 * otherwise the current origin is used.
 */
export function getAppPublicUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

export function getMobileInstallUrl(): string {
  return `${getAppPublicUrl()}/install?install=true`;
}
