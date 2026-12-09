import type { LucideIcon } from "lucide-react";

/** Factory spinner: h-8 w-8 border-3 #44AFCD */
export function Spinner({ className = "py-20" }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center ${className}`} aria-busy="true" aria-label="Loading">
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#44AFCD] border-t-transparent" />
    </div>
  );
}

export function SkeletonList({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="p23-m-list-card flex animate-pulse items-center gap-3 p-3.5">
          <div className="h-10 w-10 shrink-0 rounded-full bg-white/10" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-2/3 rounded-full bg-white/10" />
            <div className="h-2.5 w-1/3 rounded-full bg-white/[0.07]" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Factory empty state: bg-white/[0.04] border-white/5 rounded-2xl, centred muted text. */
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
    <div className="flex flex-col items-center rounded-2xl border border-white/5 bg-white/[0.04] px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#44AFCD]/20 bg-[#1B3A4B] text-[#44AFCD]">
        <Icon size={20} />
      </div>
      <p className="mt-4 text-sm font-bold text-white">{title}</p>
      {body ? <p className="mt-1.5 max-w-xs text-sm font-medium leading-relaxed text-white/50">{body}</p> : null}
      {action ? <div className="mt-5 w-full">{action}</div> : null}
    </div>
  );
}

/** Factory StatusPicker pill. Active pills take `color` (defaults to Factory blue). */
export function Pill({
  active,
  children,
  onClick,
  color = "#44AFCD",
  disabled,
}: {
  active?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className="shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95 disabled:opacity-60"
      style={{
        backgroundColor: active ? color : "rgba(255,255,255,0.08)",
        borderColor: active ? color : "rgba(255,255,255,0.15)",
        color: active ? "#FFFFFF" : "rgba(255,255,255,0.6)",
      }}
    >
      {children}
    </button>
  );
}

/** Factory contact avatar: round #1B3A4B disc, #44AFCD initials. */
export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  const letters =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] ?? "")
      .join("")
      .toUpperCase() || "?";
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full border border-white/20 object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full border border-[#44AFCD]/20 bg-[#1B3A4B] font-bold text-[#44AFCD]"
      style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.34)) }}
      aria-hidden="true"
    >
      {letters}
    </div>
  );
}

/** Factory InfoRow: uppercase micro label over the value, hairline divider. */
export function InfoRow({ label, value, href }: { label: string; value?: string | null; href?: string }) {
  if (!value) return null;
  return (
    <div className="flex flex-col border-b border-white/5 py-3 last:border-none">
      <span className="p23-m-field-label mb-1">{label}</span>
      {href ? (
        <a
          href={href}
          target={href.startsWith("http") ? "_blank" : undefined}
          rel="noreferrer"
          className="break-words text-sm font-medium leading-relaxed text-[#7DD3FC] hover:underline"
        >
          {value}
        </a>
      ) : (
        <span className="break-words text-sm font-medium leading-relaxed text-white">{value}</span>
      )}
    </div>
  );
}
