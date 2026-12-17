"use client";

import { useState } from "react";
import { ArrowUp, Plus, X } from "lucide-react";
import { inputClass } from "@/components/settings/settings-ui";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { RuleField } from "@/hooks/use-rule-settings";
import { cn } from "@/lib/utils/sample";

/** Editors for each business-rule field type. All are controlled and disabled when read-only. */

type EditorProps<T> = { field: RuleField; value: T; onChange: (value: T) => void; disabled: boolean; id: string };

type Engine = { label: string; color: string; billing_type: string; term_months: number | null; keywords: string[] };

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 });

/** A short readable form of a value, for "Default: …" in the hint and the change log. */
export function formatRuleValue(field: Pick<RuleField, "type" | "unit" | "options" | "keys">, value: unknown): string {
  if (value === null || value === undefined) return "—";
  const unit = field.unit ? ` ${field.unit}` : "";
  const label = (key: string) => field.keys?.find((k) => k.key === key)?.label ?? key;
  switch (field.type) {
    case "int":
      return `${Number(value).toLocaleString("en-GB")}${unit}`;
    case "money":
      return money.format(Number(value));
    case "bool":
      return value ? "On" : "Off";
    case "select":
      return field.options?.find((o) => o.value === value)?.label ?? String(value);
    case "multiselect":
      return (value as string[]).map((v) => field.options?.find((o) => o.value === v)?.label ?? v).join(", ") || "None";
    case "list":
      return listSummary(value as string[]);
    case "number_map":
      return Object.entries(value as Record<string, number>)
        .map(([k, v]) => `${label(k)} ${Number(v).toLocaleString("en-GB", { maximumFractionDigits: 6 })}`)
        .join(", ");
    case "text_map":
      return `${Object.keys(value as object).length} names`;
    case "list_map":
      return Object.entries(value as Record<string, string[]>)
        .map(([k, v]) => `${label(k)}: ${listSummary(v)}`)
        .join("; ");
    case "label_colors":
      return Object.values(value as Record<string, { label: string }>)
        .map((v) => v.label)
        .join(", ");
    case "engines":
      return Object.values(value as Record<string, Engine>)
        .map((e) => `${e.label} (${e.billing_type === "term" ? `${e.term_months}-month term` : "one-off"})`)
        .join(", ");
    default:
      return String(value);
  }
}

function listSummary(list: string[]): string {
  if (!list || list.length === 0) return "none";
  return list.length > 4 ? `${list.slice(0, 4).join(", ")} +${list.length - 4} more` : list.join(", ");
}

function patternOk(pattern: string | null | undefined, value: string) {
  if (!pattern) return true;
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------------------

export function NumberEditor({ field, value, onChange, disabled, id }: EditorProps<number | string>) {
  return (
    <div className="flex items-center gap-2">
      <div className="relative w-40">
        {field.type === "money" && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-gray-500">£</span>}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className={cn(inputClass, field.type === "money" && "pl-7")}
          value={value ?? ""}
          min={field.min}
          max={field.max}
          step={field.type === "money" ? "0.01" : 1}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        />
      </div>
      {field.unit && field.type !== "money" && <span className="text-[12px] text-gray-500">{field.unit}</span>}
    </div>
  );
}

export function ToggleEditor({ value, onChange, disabled, id, field }: EditorProps<boolean>) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={!!value}
      aria-label={field.label}
      disabled={disabled}
      onClick={() => onChange(!value)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        value ? "bg-dash-dark" : "bg-gray-300",
      )}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", value ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

export function SelectEditor({ field, value, onChange, disabled, id }: EditorProps<string>) {
  return (
    <SearchableSelect
      id={id}
      className={cn(inputClass, "max-w-xs")}
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={field.options ?? []}
    />
  );
}

export function MultiSelectEditor({ field, value, onChange, disabled }: EditorProps<string[]>) {
  const selected = value ?? [];
  const options = field.options ?? [];
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  if (field.ordered) {
    const rest = options.filter((o) => !selected.includes(o.value));
    return (
      <div className="flex flex-col gap-2">
        <ol className="flex flex-col gap-1.5">
          {selected.map((v, i) => (
            <li key={v} className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[13px]">
              <span className="w-5 text-[11px] font-bold text-gray-400">{i + 1}.</span>
              <span className="flex-1">{labelOf(v)}</span>
              {!disabled && i > 0 && (
                <button
                  type="button"
                  aria-label={`Move ${labelOf(v)} up`}
                  className="cursor-pointer rounded p-1 text-gray-400 hover:text-gray-700"
                  onClick={() => onChange(selected.map((x, j) => (j === i - 1 ? v : j === i ? selected[i - 1] : x)))}
                >
                  <ArrowUp size={13} />
                </button>
              )}
              {!disabled && (
                <button type="button" aria-label={`Remove ${labelOf(v)}`} className="cursor-pointer rounded p-1 text-gray-400 hover:text-red-500" onClick={() => onChange(selected.filter((x) => x !== v))}>
                  <X size={13} />
                </button>
              )}
            </li>
          ))}
        </ol>
        {!disabled && rest.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {rest.map((o) => (
              <button key={o.value} type="button" onClick={() => onChange([...selected, o.value])} className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-gray-300 px-2.5 py-1 text-[12px] text-gray-600 hover:border-gray-500">
                <Plus size={12} /> {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={field.label}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? selected.filter((v) => v !== o.value) : [...selected, o.value])}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-1 text-[12px] transition-colors disabled:cursor-not-allowed",
              on ? "border-dash-dark bg-dash-dark text-white" : "border-gray-200 bg-white text-gray-600 hover:border-gray-400",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function ListEditor({
  field,
  value,
  onChange,
  disabled,
  id,
  ariaLabel,
}: EditorProps<string[]> & { ariaLabel?: string }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const list = value ?? [];
  const add = () => {
    const items = draft.split(",").map((s) => s.trim()).filter(Boolean);
    if (items.length === 0) return;
    const bad = items.find((s) => !patternOk(field.itemPattern, s));
    if (bad) {
      setError(`"${bad}" has characters that aren't allowed here.`);
      return;
    }
    onChange(Array.from(new Set([...list, ...items])));
    setDraft("");
    setError(null);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {list.length === 0 && <span className="text-[12px] text-gray-400">None</span>}
        {list.map((item) => (
          <span key={item} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 font-mono text-[11.5px] text-gray-700">
            {item}
            {!disabled && (
              <button type="button" aria-label={`Remove ${item}`} className="cursor-pointer text-gray-400 hover:text-red-500" onClick={() => onChange(list.filter((x) => x !== item))}>
                <X size={12} />
              </button>
            )}
          </span>
        ))}
      </div>
      {!disabled && (
        <div className="flex max-w-md gap-2">
          <input
            id={id}
            aria-label={ariaLabel ?? `Add to ${field.label}`}
            className={cn(inputClass, "h-9")}
            placeholder={field.placeholder ?? "Add a value"}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <button type="button" onClick={add} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-gray-200 px-3 text-[12px] font-semibold text-gray-700 hover:bg-gray-50">
            <Plus size={13} /> Add
          </button>
        </div>
      )}
      {error && <p className="text-[11px] text-red-500">{error}</p>}
    </div>
  );
}

export function NumberMapEditor({ field, value, onChange, disabled, id }: EditorProps<Record<string, number | string>>) {
  const map = value ?? {};
  const [newKey, setNewKey] = useState("");
  const fixed = new Set((field.keys ?? []).map((k) => k.key));
  const label = (k: string) => field.keys?.find((x) => x.key === k)?.label ?? k;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {Object.entries(map).map(([k, v]) => (
          <label key={k} className="flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-1.5">
            <span className="flex-1 text-[12.5px] text-gray-700">{label(k)}</span>
            <input
              id={`${id}-${k}`}
              type="number"
              aria-label={label(k)}
              className={cn(inputClass, "h-8 w-28 text-right")}
              value={v}
              step={field.step === "any" ? "any" : 1}
              min={field.min}
              max={field.max}
              disabled={disabled}
              onChange={(e) => onChange({ ...map, [k]: e.target.value === "" ? "" : Number(e.target.value) })}
            />
            {field.unit && <span className="w-12 text-[11px] text-gray-500">{field.unit}</span>}
            {field.allowAdd && !fixed.has(k) && k !== "USD" && !disabled && (
              <button type="button" aria-label={`Remove ${k}`} className="cursor-pointer text-gray-400 hover:text-red-500" onClick={() => onChange(Object.fromEntries(Object.entries(map).filter(([x]) => x !== k)))}>
                <X size={13} />
              </button>
            )}
          </label>
        ))}
      </div>
      {field.allowAdd && !disabled && (
        <div className="flex max-w-xs gap-2">
          <input
            aria-label={field.addLabel ?? "Add"}
            className={cn(inputClass, "h-9 uppercase")}
            placeholder={field.addLabel ?? "Add"}
            value={newKey}
            maxLength={3}
            onChange={(e) => setNewKey(e.target.value.toUpperCase())}
          />
          <button
            type="button"
            disabled={!patternOk(field.keyPattern, newKey) || newKey in map}
            onClick={() => {
              onChange({ ...map, [newKey]: 1 });
              setNewKey("");
            }}
            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-gray-200 px-3 text-[12px] font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={13} /> Add
          </button>
        </div>
      )}
    </div>
  );
}

export function TextMapEditor({ field, value, onChange, disabled }: EditorProps<Record<string, string>>) {
  const map = value ?? {};
  const [newKey, setNewKey] = useState("");
  return (
    <div className="flex flex-col gap-1.5">
      {Object.entries(map).map(([k, v]) => (
        <div key={k} className="flex items-center gap-2">
          <code className="w-56 shrink-0 truncate text-[11.5px] text-gray-500" title={k}>
            {k}
          </code>
          <input aria-label={`Name for ${k}`} className={cn(inputClass, "h-8")} value={v} disabled={disabled} onChange={(e) => onChange({ ...map, [k]: e.target.value })} />
          {!disabled && (
            <button type="button" aria-label={`Remove ${k}`} className="cursor-pointer text-gray-400 hover:text-red-500" onClick={() => onChange(Object.fromEntries(Object.entries(map).filter(([x]) => x !== k)))}>
              <X size={13} />
            </button>
          )}
        </div>
      ))}
      {field.allowAdd && !disabled && (
        <div className="flex max-w-md gap-2 pt-1">
          <input aria-label={field.addLabel ?? "Add key"} className={cn(inputClass, "h-9 font-mono")} placeholder={field.addLabel ?? "key"} value={newKey} onChange={(e) => setNewKey(e.target.value.toLowerCase())} />
          <button
            type="button"
            disabled={!newKey || !patternOk(field.keyPattern, newKey) || newKey in map}
            onClick={() => {
              onChange({ ...map, [newKey]: newKey.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) });
              setNewKey("");
            }}
            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-gray-200 px-3 text-[12px] font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={13} /> Add
          </button>
        </div>
      )}
    </div>
  );
}

export function ListMapEditor({ field, value, onChange, disabled, id }: EditorProps<Record<string, string[]>>) {
  const map = value ?? {};
  return (
    <div className="flex flex-col divide-y divide-gray-100 rounded-xl border border-gray-100">
      {(field.keys ?? []).map((k) => (
        <div key={k.key} className="grid gap-2 px-3 py-2.5 sm:grid-cols-[150px_1fr]">
          <span className="pt-1 text-[12.5px] font-medium text-gray-700">{k.label}</span>
          <ListEditor
            field={field}
            id={`${id}-${k.key}`}
            ariaLabel={`Add to ${k.label}`}
            value={map[k.key] ?? []}
            disabled={disabled}
            onChange={(list) => onChange({ ...map, [k.key]: list })}
          />
        </div>
      ))}
    </div>
  );
}

export function LabelColorsEditor({ value, onChange, disabled }: EditorProps<Record<string, { label: string; color: string }>>) {
  const map = value ?? {};
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {Object.entries(map).map(([k, v]) => (
        <div key={k} className="flex items-center gap-2">
          <input type="color" aria-label={`Colour for ${v.label}`} className="h-8 w-10 shrink-0 cursor-pointer rounded border border-gray-200 bg-white p-0.5 disabled:cursor-not-allowed" value={v.color} disabled={disabled} onChange={(e) => onChange({ ...map, [k]: { ...v, color: e.target.value } })} />
          <input aria-label={`Name for ${k}`} className={cn(inputClass, "h-8")} value={v.label} maxLength={40} disabled={disabled} onChange={(e) => onChange({ ...map, [k]: { ...v, label: e.target.value } })} />
        </div>
      ))}
    </div>
  );
}

export function EnginesEditor({ field, value, onChange, disabled, id }: EditorProps<Record<string, Engine>>) {
  const map = value ?? {};
  const set = (k: string, patch: Partial<Engine>) => onChange({ ...map, [k]: { ...map[k], ...patch } });
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {Object.entries(map).map(([k, e]) => (
        <div key={k} className="flex flex-col gap-2.5 rounded-xl border border-gray-100 bg-gray-50/50 p-3">
          <div className="flex items-center gap-2">
            <input type="color" aria-label={`Colour for ${e.label}`} className="h-8 w-10 shrink-0 cursor-pointer rounded border border-gray-200 bg-white p-0.5" value={e.color} disabled={disabled} onChange={(ev) => set(k, { color: ev.target.value })} />
            <input aria-label={`Name of ${k}`} className={cn(inputClass, "h-8 font-semibold")} value={e.label} maxLength={40} disabled={disabled} onChange={(ev) => set(k, { label: ev.target.value })} />
          </div>
          <div className="flex items-center gap-2">
            <SearchableSelect
              aria-label={`Billing for ${e.label}`}
              className={cn(inputClass, "h-8")}
              value={e.billing_type}
              disabled={disabled}
              onChange={(val) => set(k, { billing_type: val, term_months: val === "term" ? (e.term_months ?? 12) : null })}
              options={[
                { value: "one_off", label: "One-off" },
                { value: "term", label: "Term" },
              ]}
            />
            {e.billing_type === "term" && (
              <label className="flex shrink-0 items-center gap-1.5 text-[12px] text-gray-600">
                <input type="number" aria-label={`Term months for ${e.label}`} className={cn(inputClass, "h-8 w-16")} min={1} max={60} value={e.term_months ?? ""} disabled={disabled} onChange={(ev) => set(k, { term_months: ev.target.value === "" ? null : Number(ev.target.value) })} />
                months
              </label>
            )}
          </div>
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Keywords</p>
            <ListEditor field={{ ...field, itemPattern: null, placeholder: "e.g. market entry" }} id={`${id}-${k}-keywords`} ariaLabel={`Add keyword to ${e.label}`} value={e.keywords} disabled={disabled} onChange={(keywords) => set(k, { keywords })} />
          </div>
        </div>
      ))}
    </div>
  );
}
