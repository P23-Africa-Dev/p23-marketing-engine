/**
 * Display formatting shared across the app, so a date, a duration or an
 * amount reads the same on every page. All functions are pure.
 */

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "5 Dec 2026"; `fallback` (default "—") when the value is missing or invalid. */
export function formatDate(value: string | null | undefined): string;
export function formatDate<F extends string | null>(value: string | null | undefined, fallback: F): string | F;
export function formatDate(value: string | null | undefined, fallback: string | null = "—"): string | null {
  const date = toDate(value);
  return date ? date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : fallback;
}

/** "5 Dec 2026, 14:05" in the viewer's locale; `fallback` (default "—") when missing or invalid. */
export function formatDateTime(value: string | null | undefined): string;
export function formatDateTime<F extends string | null>(value: string | null | undefined, fallback: F): string | F;
export function formatDateTime(value: string | null | undefined, fallback: string | null = "—"): string | null {
  const date = toDate(value);
  return date
    ? date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : fallback;
}

/** Elapsed time from milliseconds: "42s", "3m 5s". */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

/** Whole pounds: "£1,235". */
export function formatGbp(value: number): string {
  return `£${Math.round(value).toLocaleString("en-GB")}`;
}

/** Grouped thousands: "12,480". */
export function formatCompactNumber(value: number): string {
  return value.toLocaleString("en-US");
}
