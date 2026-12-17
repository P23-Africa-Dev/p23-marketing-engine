"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, History, Loader2, Lock, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import { errorMessage, FormActions, PanelError, PanelLoading, SettingsButton } from "@/components/settings/settings-ui";
import {
  EnginesEditor,
  formatRuleValue,
  LabelColorsEditor,
  ListEditor,
  ListMapEditor,
  MultiSelectEditor,
  NumberEditor,
  NumberMapEditor,
  SelectEditor,
  TextMapEditor,
  ToggleEditor,
} from "@/components/settings/rules/rule-field-editors";
import {
  RuleSettingsError,
  useResetRuleGroup,
  useRuleChanges,
  useRuleSettings,
  useSaveRuleGroup,
  type RecalcStatus,
  type RuleField,
  type RuleGroup,
} from "@/hooks/use-rule-settings";
import { cn } from "@/lib/utils/sample";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** One group of business rules (Settings → Business rules), drawn from the registry. */
export function RuleSettingsPanel({ groupId }: { groupId: string }) {
  const query = useRuleSettings();
  const group = query.data?.groups.find((g) => g.id === groupId);

  if (query.isLoading) {
    return (
      <SettingsSectionCard title="Business rules" scope="organization">
        <PanelLoading />
      </SettingsSectionCard>
    );
  }
  if (query.error || !group) {
    return (
      <SettingsSectionCard title="Business rules" scope="organization">
        <PanelError error={query.error ?? new Error("This group of rules wasn't found.")} what="these rules" onRetry={() => void query.refetch()} />
      </SettingsSectionCard>
    );
  }
  // A save (or another admin's change) gives new values, which starts a fresh form.
  const version = JSON.stringify(group.fields.map((f) => f.value));
  return <GroupForm key={version} group={group} canEdit={query.data!.canEdit} />;
}

function GroupForm({ group, canEdit }: { group: RuleGroup; canEdit: boolean }) {
  const saved = useMemo(() => Object.fromEntries(group.fields.map((f) => [f.key, f.value])), [group]);
  const [draft, setDraft] = useState<Record<string, unknown>>(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const save = useSaveRuleGroup();
  const reset = useResetRuleGroup();

  const changed = group.fields.filter((f) => !same(draft[f.key], saved[f.key]));
  const anyCustomised = group.fields.some((f) => f.customised);

  const onSave = () => {
    setErrors({});
    save.mutate(
      { group: group.id, values: Object.fromEntries(changed.map((f) => [f.key, draft[f.key]])) },
      {
        onSuccess: ({ message, data }) => {
          const recalc = data.groups.find((g) => g.id === group.id)?.recalc ?? [];
          toast.success(message, recalc.length && data.changed ? { description: `${recalc.map((r) => r.label).join(" and ")} in the background.` } : undefined);
        },
        onError: (e) => {
          if (e instanceof RuleSettingsError) setErrors(e.fieldErrors);
          toast.error(errorMessage(e, "Couldn't save the rules."));
        },
      },
    );
  };

  const onReset = () => {
    reset.mutate(group.id, {
      onSuccess: ({ message }) => {
        setConfirmReset(false);
        toast.success(message);
      },
      onError: (e) => toast.error(errorMessage(e, "Couldn't restore the defaults.")),
    });
  };

  return (
    <SettingsSectionCard
      title={group.title}
      description={group.description}
      scope="organization"
      info={{ what: group.description, how: "Each rule has its own ⓘ with its default. Saving takes effect straight away; only admins can change these." }}
    >
      <div className="flex flex-col gap-5" data-testid={`rule-group-${group.id}`}>
        <StatusLine group={group} canEdit={canEdit} />

        <div className="flex flex-col divide-y divide-black/5">
          {group.fields.map((field) => (
            <FieldRow
              key={field.key}
              field={field}
              value={draft[field.key]}
              dirty={!same(draft[field.key], saved[field.key])}
              error={errors[field.key]}
              disabled={!canEdit || save.isPending}
              onChange={(v) => {
                setDraft((d) => ({ ...d, [field.key]: v }));
                setErrors((e) => {
                  const next = { ...e };
                  delete next[field.key];
                  return next;
                });
              }}
            />
          ))}
        </div>

        <div>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-gray-500 hover:text-gray-800"
            aria-expanded={showChanges}
            onClick={() => setShowChanges((v) => !v)}
          >
            <History size={13} /> {showChanges ? "Hide" : "Show"} recent changes
          </button>
          {showChanges && <ChangeLog group={group} />}
        </div>

        {canEdit && (
          <FormActions>
            {confirmReset ? (
              <>
                <span className="mr-auto text-[12px] text-gray-600">Restore every rule in this group to its default?</span>
                <SettingsButton variant="secondary" onClick={() => setConfirmReset(false)}>
                  Cancel
                </SettingsButton>
                <SettingsButton loading={reset.isPending} onClick={onReset}>
                  Restore defaults
                </SettingsButton>
              </>
            ) : (
              <>
                <SettingsButton variant="secondary" className="mr-auto" disabled={!anyCustomised || save.isPending} onClick={() => setConfirmReset(true)}>
                  <RotateCcw size={13} /> Reset to defaults
                </SettingsButton>
                {changed.length > 0 && (
                  <SettingsButton
                    variant="secondary"
                    onClick={() => {
                      setDraft(saved);
                      setErrors({});
                    }}
                  >
                    Discard
                  </SettingsButton>
                )}
                <SettingsButton loading={save.isPending} disabled={changed.length === 0} onClick={onSave}>
                  {changed.length > 1 ? `Save ${changed.length} changes` : "Save"}
                </SettingsButton>
              </>
            )}
          </FormActions>
        )}
      </div>
    </SettingsSectionCard>
  );
}

function StatusLine({ group, canEdit }: { group: RuleGroup; canEdit: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 text-[12px] text-gray-500">
      {!canEdit && (
        <p className="inline-flex items-center gap-1.5">
          <Lock size={12} /> Only admins can change these rules. They&apos;re shown so everyone knows how figures are worked out.
        </p>
      )}
      {group.lastChange?.at && (
        <p>
          Last changed by {group.lastChange.by ?? "someone"}, {ago(group.lastChange.at)}.
        </p>
      )}
      {group.recalc.filter((r) => r.state !== "idle").map((r) => (
        <RecalcLine key={r.task} status={r} />
      ))}
    </div>
  );
}

function RecalcLine({ status }: { status: RecalcStatus }) {
  if (status.state === "queued" || status.state === "running") {
    return (
      <p className="inline-flex items-center gap-1.5 text-amber-700" role="status">
        <Loader2 size={12} className="animate-spin" /> {status.label}… Figures update when this finishes.
      </p>
    );
  }
  if (status.state === "failed") {
    return (
      <p className="inline-flex items-center gap-1.5 text-red-600">
        <TriangleAlert size={12} /> {status.label} failed {ago(status.at)}: {status.message}
      </p>
    );
  }
  return (
    <p className="inline-flex items-center gap-1.5 text-emerald-700">
      <CheckCircle2 size={12} /> {status.label}: done {ago(status.at)}
      {status.message ? ` · ${status.message}` : ""}
    </p>
  );
}

function FieldRow({
  field,
  value,
  dirty,
  error,
  disabled,
  onChange,
}: {
  field: RuleField;
  value: unknown;
  dirty: boolean;
  error?: string;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const id = `rule-${field.key.replace(/[^a-z0-9]+/gi, "-")}`;
  const inline = field.type === "int" || field.type === "money" || field.type === "bool" || field.type === "select";
  const note = [`Default: ${formatRuleValue(field, field.default)}.`, field.note].filter(Boolean).join(" ");

  return (
    <div className={cn("flex flex-col gap-2 py-4 first:pt-0 last:pb-0", inline && "sm:flex-row sm:items-center sm:justify-between sm:gap-6")} data-testid={`rule-field-${field.key}`}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <label htmlFor={id} className="text-[13px] font-semibold text-gray-800">
            {field.label}
          </label>
          <InfoHint id={field.key} label={`About ${field.label}`} definition={{ what: field.hint.what, how: field.hint.how, note }} className="text-gray-500" />
          {field.customised && !dirty && <span className="rounded-full bg-dash-dark/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-dash-dark">Customised</span>}
          {dirty && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">Unsaved</span>}
        </div>
        {error && <p className="text-[11.5px] text-red-500">{error}</p>}
      </div>
      <div className={cn("min-w-0", inline && "sm:shrink-0")}>
        <Editor field={field} value={value} onChange={onChange} disabled={disabled} id={id} />
      </div>
    </div>
  );
}

function Editor({ field, value, onChange, disabled, id }: { field: RuleField; value: unknown; onChange: (v: unknown) => void; disabled: boolean; id: string }) {
  const props = { field, onChange, disabled, id };
  switch (field.type) {
    case "int":
    case "money":
      return <NumberEditor {...props} value={value as number} />;
    case "bool":
      return <ToggleEditor {...props} value={value as boolean} />;
    case "select":
      return <SelectEditor {...props} value={value as string} />;
    case "multiselect":
      return <MultiSelectEditor {...props} value={value as string[]} />;
    case "list":
      return <ListEditor {...props} value={value as string[]} />;
    case "number_map":
      return <NumberMapEditor {...props} value={value as Record<string, number>} />;
    case "text_map":
      return <TextMapEditor {...props} value={value as Record<string, string>} />;
    case "list_map":
      return <ListMapEditor {...props} value={value as Record<string, string[]>} />;
    case "label_colors":
      return <LabelColorsEditor {...props} value={value as Record<string, { label: string; color: string }>} />;
    case "engines":
      return <EnginesEditor {...props} value={value as never} />;
    default:
      return null;
  }
}

function ChangeLog({ group }: { group: RuleGroup }) {
  const changes = useRuleChanges(group.id, true);
  const fields = new Map(group.fields.map((f) => [f.key, f]));
  if (changes.isLoading) return <PanelLoading />;
  if (changes.error) return <PanelError error={changes.error} what="the change history" />;
  if (!changes.data?.length) return <p className="mt-2 text-[12px] text-gray-400">No changes yet: every rule is on its default.</p>;
  return (
    <ul className="mt-2 flex flex-col gap-1.5">
      {changes.data.map((c) => {
        const f = fields.get(c.key);
        return (
          <li key={c.id} className="rounded-lg bg-gray-50 px-3 py-2 text-[12px] text-gray-600">
            <span className="font-semibold text-gray-800">{c.label}</span>: {f ? formatRuleValue(f, c.old) : "—"} → {f ? formatRuleValue(f, c.new) : "—"}
            <span className="text-gray-400">
              {" "}
              · {c.by ?? "someone"}, {ago(c.at)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
