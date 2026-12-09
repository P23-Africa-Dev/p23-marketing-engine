import type { LucideIcon } from "lucide-react";

export function SkeletonList({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="p23-m-card flex animate-pulse items-center gap-3 p-4">
          <div className="h-11 w-11 shrink-0 rounded-2xl bg-white/10" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-2/3 rounded-full bg-white/10" />
            <div className="h-2.5 w-1/3 rounded-full bg-white/[0.07]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="p23-m-card flex flex-col items-center px-6 py-10 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2ae9c9]/25 bg-[#2ae9c9]/10 text-[#2ae9c9]">
        <Icon size={24} />
      </div>
      <p className="mt-4 text-base font-semibold">{title}</p>
      {body ? <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-white/60">{body}</p> : null}
      {action ? <div className="mt-5 w-full">{action}</div> : null}
    </div>
  );
}

export function Pill({
  active,
  children,
  onClick,
}: {
  active?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
        active
          ? "border-[#2ae9c9] bg-[#2ae9c9] text-[#022228]"
          : "border-white/10 bg-white/5 text-white/75"
      }`}
    >
      {children}
    </button>
  );
}

export function Avatar({ name, src, size = 44 }: { name: string; src?: string | null; size?: number }) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? "")
    .join("")
    .toUpperCase() || "?";
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-2xl object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0d6e6e] to-[#09353f] text-sm font-bold text-white"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {letters}
    </div>
  );
}
