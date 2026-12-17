"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { useMetricDefinition, type MetricDefinition, type MetricKey } from "@/lib/dashboard/metric-definitions";

const WIDTH = 240;
const GAP = 6;

type InfoHintProps = {
  /** A dashboard/analytics figure; its text comes from MetricDefinitionsContext. */
  metric?: MetricKey;
  /** Or the text itself (settings fields). `id` names the test ids. */
  definition?: Partial<MetricDefinition> & { what: string };
  id?: string;
  /** Accessible name, e.g. "About total revenue". */
  label: string;
  className?: string;
};

/**
 * A faint ⓘ beside a figure. Pointing at it (or focusing / tapping it) shows
 * a small note explaining what the figure is and how it is counted. Nothing
 * opens by itself and the layout never shifts (the note floats in a portal,
 * so it is never clipped by its card).
 */
export function InfoHint({ metric, definition: given, id, label, className = "" }: InfoHintProps) {
  const fromContext = useMetricDefinition((metric ?? "") as MetricKey);
  const definition = given ?? fromContext;
  const testKey = metric ?? id ?? "hint";
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipId = useId();

  const place = useCallback(() => {
    const anchor = anchorRef.current?.getBoundingClientRect();
    if (!anchor) return;
    const height = tipRef.current?.offsetHeight ?? 120;
    const viewportW = window.innerWidth;
    const left = Math.min(Math.max(8, anchor.left + anchor.width / 2 - WIDTH / 2), viewportW - WIDTH - 8);
    const below = anchor.bottom + GAP;
    const top = below + height > window.innerHeight - 8 && anchor.top - GAP - height > 8 ? anchor.top - GAP - height : below;
    setPosition({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onPointer = (e: PointerEvent) => {
      if (!anchorRef.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  if (!definition) return null;

  return (
    <>
      <span
        ref={anchorRef}
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-describedby={open ? tipId : undefined}
        data-testid={`info-hint-${testKey}`}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            setOpen((v) => !v);
          }
        }}
        className={`inline-flex shrink-0 cursor-help items-center justify-center rounded-full align-middle opacity-50 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current ${className}`}
      >
        <Info size={13} strokeWidth={2} aria-hidden="true" />
      </span>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tipRef}
            id={tipId}
            role="tooltip"
            data-testid={`info-hint-tip-${testKey}`}
            className="pointer-events-none fixed z-[120] rounded-xl border border-white/15 bg-[#04141a]/95 px-3 py-2.5 text-left text-[12px] leading-[1.5] text-white/85 shadow-xl backdrop-blur-sm transition-opacity duration-100"
            style={{ width: WIDTH, top: position?.top ?? -9999, left: position?.left ?? -9999, opacity: position ? 1 : 0 }}
          >
            <p className="font-semibold text-white">{definition.what}</p>
            {definition.how && <p className="mt-1">{definition.how}</p>}
            {definition.note && <p className="mt-1 text-white/55">{definition.note}</p>}
          </div>,
          document.body,
        )}
    </>
  );
}
