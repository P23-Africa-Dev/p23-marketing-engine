"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bold, FileText, Heading2, ImageIcon, Italic, Link2, List, Search, Upload, X } from "lucide-react";
import { TRANSLATION_LOCALES, type Locale, type Translations } from "@/lib/api/legacy-modules";
import { inputClass } from "./legacy-ui";

export const textareaClass =
  "w-full bg-white border border-[#09232d]/14 rounded-2xl py-2.5 px-4 text-[13px] text-[#09232d] placeholder:text-[#94a3b8] outline-none focus:border-[#0d9488] focus:ring-2 focus:ring-[#2ae9c9]/35 transition-all";

export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="text-[12px] font-semibold text-[#09232d]">
        {label} {required && <span className="text-rose-500">*</span>}
      </span>
      <div className="mt-1.5">{children}</div>
      {hint && !error && <p className="mt-1 text-[11px] text-[#64748b]">{hint}</p>}
      {error && <p className="mt-1 text-[11px] font-semibold text-rose-600">{error}</p>}
    </label>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="relative flex-1 min-w-0">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b]" size={15} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className={`${inputClass} pl-10`}
      />
    </div>
  );
}

export function SegmentedTabs<T extends string>({
  value,
  onChange,
  tabs,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: Array<{ value: T; label: string; count?: number }>;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex items-center gap-1 rounded-full bg-[#eef3f5] border border-[#09232d]/[0.07] p-1 w-fit max-w-full overflow-x-auto shrink-0"
    >
      {tabs.map((tab) => {
        const active = value === tab.value;
        return (
          <button
            key={tab.value || "all"}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
              active
                ? "bg-[#09232d] text-white shadow-xs"
                : "text-[#475569] hover:text-[#09232d] hover:bg-white/60"
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`ml-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums ${
                  active ? "bg-[#2ae9c9]/20 text-[#2ae9c9]" : "bg-[#09232d]/[0.06] text-[#64748b]"
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Renders HTML authored on the old website in a sandboxed frame:
 * no scripts run and it cannot reach this app (tokens stay safe).
 */
export function HtmlPreview({
  html,
  height = 280,
  title = "Preview",
}: {
  html: string | null | undefined;
  height?: number;
  title?: string;
}) {
  if (!html) return <p className="text-[13px] text-[#94a3b8]">—</p>;
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:13px;line-height:1.6;color:#09232d;margin:0;padding:14px;word-wrap:break-word}
    img{max-width:100%;height:auto;border-radius:10px}a{color:#0d9488}
  </style></head><body>${html}</body></html>`;
  return (
    <iframe
      title={title}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      srcDoc={doc}
      className="w-full rounded-2xl border border-[#09232d]/10 bg-white"
      style={{ height }}
    />
  );
}

type EditorTool = "bold" | "italic" | "heading" | "list" | "link";

const WRAPS: Record<Exclude<EditorTool, "link">, [string, string, string]> = {
  bold: ["<strong>", "</strong>", "text"],
  italic: ["<em>", "</em>", "text"],
  heading: ["<h3>", "</h3>", "Heading"],
  list: ["<ul>\n  <li>", "</li>\n</ul>", "Item"],
};

const EDITOR_TOOLS = [
  { icon: Bold, label: "Bold", tool: "bold" },
  { icon: Italic, label: "Italic", tool: "italic" },
  { icon: Heading2, label: "Heading", tool: "heading" },
  { icon: List, label: "List", tool: "list" },
  { icon: Link2, label: "Link", tool: "link" },
] as const satisfies ReadonlyArray<{ icon: typeof Bold; label: string; tool: EditorTool }>;

/** Small HTML editor: textarea with formatting shortcuts and a safe preview. */
export function HtmlEditor({
  value,
  onChange,
  rows = 10,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  id?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);

  function wrap(before: string, after = "", placeholder = "text") {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const selected = value.slice(s, e) || placeholder;
    const next = value.slice(0, s) + before + selected + after + value.slice(e);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + selected.length);
    });
  }

  function apply(tool: EditorTool) {
    if (tool === "link") {
      const url = window.prompt("Link URL", "https://");
      if (url) wrap(`<a href="${url.replace(/"/g, "&quot;")}">`, "</a>", "link text");
      return;
    }
    const [before, after, placeholder] = WRAPS[tool];
    wrap(before, after, placeholder);
  }

  return (
    <div className="rounded-2xl border border-[#09232d]/14 bg-white overflow-hidden focus-within:border-[#0d9488] focus-within:ring-2 focus-within:ring-[#2ae9c9]/35 transition-all">
      <div className="flex items-center justify-between gap-2 border-b border-[#09232d]/[0.07] bg-[#f4f7f8] px-2.5 py-1.5">
        <div className="flex items-center gap-0.5">
          {EDITOR_TOOLS.map(({ icon: Icon, label, tool }) => (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              onClick={() => apply(tool)}
              disabled={preview}
              className="rounded-lg p-1.5 text-[#475569] hover:bg-white hover:text-[#09232d] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Icon size={14} />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          className="rounded-full bg-[#e6fbf7] px-3 py-1 text-[11px] font-bold text-[#0b6b5c] hover:bg-[#ccf7ec] transition-colors cursor-pointer"
        >
          {preview ? "Edit HTML" : "Preview"}
        </button>
      </div>
      {preview ? (
        <div className="p-2.5 bg-[#f8fafb]">
          <HtmlPreview html={value} height={rows * 22} />
        </div>
      ) : (
        <textarea
          id={id}
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          className="w-full px-4 py-3 text-[13px] font-mono text-[#09232d] outline-none resize-y"
        />
      )}
    </div>
  );
}

/** Image / PDF picker showing the current file and allowing removal. */
export function FilePicker({
  label,
  accept,
  kind,
  file,
  currentUrl,
  removed,
  onFile,
  onRemoveChange,
  hint,
  error,
}: {
  label: string;
  accept: string;
  kind: "image" | "pdf";
  file: File | null;
  currentUrl?: string | null;
  removed?: boolean;
  onFile: (f: File | null) => void;
  onRemoveChange?: (removed: boolean) => void;
  hint?: string;
  error?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrl = useMemo(() => (file && kind === "image" ? URL.createObjectURL(file) : null), [file, kind]);
  useEffect(
    () => () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
    [objectUrl],
  );

  const shownUrl = objectUrl ?? (!removed ? currentUrl : null);
  const Icon = kind === "image" ? ImageIcon : FileText;

  return (
    <Field label={label} hint={hint} error={error}>
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-[#09232d]/20 bg-white p-3 hover:border-[#0d9488]/60 transition-colors">
        {kind === "image" && shownUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={shownUrl}
            alt=""
            className="h-14 w-20 shrink-0 rounded-xl object-cover border border-[#09232d]/10"
          />
        ) : (
          <div className="h-14 w-14 shrink-0 rounded-xl bg-[#eef7f6] border border-[#0d9488]/15 flex items-center justify-center text-[#0d9488]">
            <Icon size={20} />
          </div>
        )}
        <div className="min-w-0 flex-1 text-[12px]">
          {file ? (
            <p className="truncate font-semibold text-[#09232d]">{file.name}</p>
          ) : shownUrl ? (
            <a
              href={shownUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate block font-semibold text-[#0d9488] hover:underline"
            >
              Current {kind}
            </a>
          ) : (
            <p className="text-[#64748b]">{removed ? `The current ${kind} will be removed` : `No ${kind} uploaded`}</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-full bg-[#e6fbf7] px-2.5 py-0.5 text-[11px] font-bold text-[#0b6b5c] hover:bg-[#ccf7ec] transition-colors cursor-pointer"
            >
              <Upload size={11} /> {file || shownUrl ? "Replace" : "Upload"}
            </button>
            {file && (
              <button
                type="button"
                onClick={() => onFile(null)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748b] hover:text-[#09232d] cursor-pointer"
              >
                <X size={11} /> Clear
              </button>
            )}
            {!file && currentUrl && onRemoveChange && (
              <button
                type="button"
                onClick={() => onRemoveChange(!removed)}
                className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
              >
                {removed ? "Keep current" : "Remove"}
              </button>
            )}
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            onFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </div>
    </Field>
  );
}

/** fr / de / nl versions of translatable fields (blank = falls back to English). */
export function TranslationsEditor({
  fields,
  value,
  onChange,
}: {
  fields: Array<{ key: string; label: string; html?: boolean; multiline?: boolean }>;
  value: Translations;
  onChange: (v: Translations) => void;
}) {
  const [locale, setLocale] = useState<Locale>("fr");
  const current = value[locale] ?? {};
  const set = (key: string, v: string) => onChange({ ...value, [locale]: { ...current, [key]: v } });

  return (
    <div
      className="rounded-2xl border border-[#7c3aed]/15 p-4"
      style={{ background: "linear-gradient(135deg, #faf7ff 0%, #f3ecff 100%)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12.5px] font-bold text-[#241b38]">Translations</p>
          <p className="mt-0.5 text-[11px] text-[#5b3f8c]">
            Leave a field blank to show the English text on the website.
          </p>
        </div>
        <SegmentedTabs
          label="Language"
          value={locale}
          onChange={setLocale}
          tabs={TRANSLATION_LOCALES.map((l) => ({ value: l.code, label: l.label }))}
        />
      </div>
      <div className="mt-3.5 space-y-3">
        {fields.map((f) => (
          <Field key={`${locale}-${f.key}`} label={f.label}>
            {f.html ? (
              <HtmlEditor value={current[f.key] ?? ""} onChange={(v) => set(f.key, v)} rows={6} />
            ) : f.multiline ? (
              <textarea
                value={current[f.key] ?? ""}
                onChange={(e) => set(f.key, e.target.value)}
                rows={3}
                className={textareaClass}
              />
            ) : (
              <input
                value={current[f.key] ?? ""}
                onChange={(e) => set(f.key, e.target.value)}
                className={inputClass}
              />
            )}
          </Field>
        ))}
      </div>
    </div>
  );
}

/**
 * Centered modal (portaled above drawers) for forms.
 * Strictly enforces a fixed header, scrollable middle body, and fixed footer.
 */
export function FormModal({
  isOpen,
  eyebrow = "P23 Africa · Back Office",
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = "max-w-[720px]",
}: {
  isOpen: boolean;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] flex items-end sm:items-center justify-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0 bg-[#021920]/70 backdrop-blur-[4px]" onClick={onClose} />
      <div
        className={`relative z-10 flex max-h-[92dvh] sm:max-h-[88dvh] w-full ${width} flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px] bg-white shadow-[0_28px_72px_-12px_rgba(2,24,30,0.48)] border border-[#09232d]/12`}
      >
        {/* Fixed Header */}
        <div
          className="relative shrink-0 overflow-hidden flex items-start justify-between gap-4 border-b border-white/10 px-5 sm:px-6 py-4 text-white"
          style={{
            background:
              "radial-gradient(65% 130% at 92% 0%, rgba(42, 233, 201, 0.16) 0%, transparent 65%), linear-gradient(135deg, #071e24 0%, #09232d 58%, #123e4c 100%)",
          }}
        >
          <div className="relative z-10 min-w-0">
            {eyebrow && (
              <p className="text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#2ae9c9]">
                {eyebrow}
              </p>
            )}
            <h2 className="mt-0.5 text-[17px] sm:text-[18px] font-bold text-white leading-snug">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-[12px] text-white/70">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Middle Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain legacy-scroll bg-[#f8fafb] px-5 sm:px-6 py-5">
          {children}
        </div>

        {/* Fixed Footer */}
        {footer !== null && footer !== undefined && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 border-t border-[#09232d]/[0.08] bg-white px-5 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(9,35,45,0.1)]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export const ghostButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full border border-[#09232d]/14 bg-white px-4 py-2 text-[12px] font-semibold text-[#09232d] hover:bg-[#f0f6f8] hover:border-[#0d9488]/40 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap";

/** First validation message per field from a MarketingApiError. */
export function fieldErrors(err: unknown): Record<string, string> {
  const errors = (err as { errors?: Record<string, string[]> | null } | null)?.errors;
  if (!errors) return {};
  return Object.fromEntries(Object.entries(errors).map(([k, v]) => [k.split(".")[0], v[0]]));
}
