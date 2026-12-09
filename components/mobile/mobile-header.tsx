"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStoredUser } from "@/components/mobile/use-stored-user";
import { resolveAvatarSrc } from "@/lib/avatar";

function initials(name?: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "P2";
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
}

type MobileHeaderProps = {
  title: string;
  subtitle?: string;
  /** Show Factory's "‹" back button; a string is the fallback route. */
  back?: boolean | string;
  /** Right-hand actions (e.g. Edit pill, delete button). Replaces the avatar. */
  actions?: React.ReactNode;
  /** Optional content between back button and actions (e.g. search bar). */
  children?: React.ReactNode;
};

/** Factory agent PWA header: ‹ back, bold title, round actions on the right. */
export function MobileHeader({ title, subtitle, back, actions, children }: MobileHeaderProps) {
  const router = useRouter();
  const user = useStoredUser();

  function goBack() {
    if (typeof back === "string" && window.history.length <= 1) {
      router.push(back);
      return;
    }
    router.back();
  }

  return (
    <header className="p23-m-safe-top relative z-10 mb-6 flex items-center justify-between gap-2 px-5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {back ? (
          <button
            type="button"
            onClick={goBack}
            aria-label="Go back"
            className="flex h-10 w-10 shrink-0 items-center justify-center text-3xl font-light text-white/90 transition-colors hover:text-white focus:outline-none"
          >
            ‹
          </button>
        ) : null}
        {children ?? (
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-white">{title}</h2>
            {subtitle ? <p className="truncate text-xs text-white/50">{subtitle}</p> : null}
          </div>
        )}
      </div>
      {actions ?? (
        <Link
          href="/more"
          aria-label="Account and more"
          className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/[0.08] text-xs font-bold text-[#44AFCD] transition-all hover:bg-white/[0.12] active:scale-95"
        >
          {user?.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={resolveAvatarSrc(user.avatar)} alt="" className="h-full w-full rounded-full object-cover" />
          ) : (
            initials(user?.name)
          )}
        </Link>
      )}
    </header>
  );
}
