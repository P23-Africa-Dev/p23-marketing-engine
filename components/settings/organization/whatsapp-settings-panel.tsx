"use client";

import { SettingHint } from "@/components/settings/settings-ui";
import { useState } from "react";
import { AlertTriangle, ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  useUpdateWhatsAppSettings,
  useWhatsAppSettings,
  useWhatsAppStatus,
  useWhatsAppTemplateActions,
} from "@/hooks/use-whatsapp";
import { renderTemplate, type WhatsAppSettings, type WhatsAppSettingsUpdate } from "@/lib/api/whatsapp";
import { humanTemplateName } from "@/components/crm/whatsapp/template-picker";

const QUALITY_STYLES: Record<string, string> = {
  GREEN: "bg-emerald-50 text-emerald-700",
  YELLOW: "bg-amber-50 text-amber-700",
  RED: "bg-red-50 text-red-700",
};

const TEMPLATE_STATUS: Record<string, { label: string; className: string }> = {
  APPROVED: { label: "Approved", className: "bg-emerald-50 text-emerald-700" },
  PENDING: { label: "Waiting for Meta", className: "bg-amber-50 text-amber-700" },
  IN_APPEAL: { label: "In appeal", className: "bg-amber-50 text-amber-700" },
  REJECTED: { label: "Rejected", className: "bg-red-50 text-red-700" },
  PAUSED: { label: "Paused by Meta", className: "bg-red-50 text-red-700" },
  DISABLED: { label: "Disabled", className: "bg-red-50 text-red-700" },
};

/** The field used for {{n}} when no choice was saved (same default as the server). */
export function mappedField(map: Record<string, string>, n: number): string {
  return map[String(n)] ?? (n === 1 ? "first_name" : "enquiry_topic");
}

/** Template text with sample lead values, for the live preview. */
export function previewGreeting(settings: WhatsAppSettings, templateId: number | null): string | null {
  const template = settings.templates.find((t) => t.id === templateId);
  if (!template) return null;
  const samples = Object.fromEntries(settings.variable_fields.map((f) => [f.key, f.sample]));
  const values = Array.from(
    { length: template.variable_count },
    (_, i) => samples[mappedField(settings.greeting_variable_map, i + 1)] ?? "",
  );
  return renderTemplate(template.body, values);
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer ${
        checked ? "bg-[#16A34A]" : "bg-gray-300"
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${
          checked ? "left-[22px]" : "left-0.5"
        }`}
      />
    </button>
  );
}

export function WhatsAppSettingsPanel() {
  const { data: status } = useWhatsAppStatus();
  const { data: settings, isLoading } = useWhatsAppSettings();
  const update = useUpdateWhatsAppSettings();
  const { sync, createStarter } = useWhatsAppTemplateActions();
  const [showMore, setShowMore] = useState(false);

  function save(patch: WhatsAppSettingsUpdate, success?: string) {
    update.mutate(patch, {
      onSuccess: () => {
        if (success) toast.success(success);
      },
      onError: (error) => toast.error(errorText(error, "Couldn't save the WhatsApp settings.")),
    });
  }

  if (isLoading || !settings) {
    return (
      <SettingsSectionCard title="WhatsApp" description="Welcome new website enquiries on WhatsApp" scope="organization">
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-gray-400" size={22} />
        </div>
      </SettingsSectionCard>
    );
  }

  const canEdit = settings.can_manage && settings.configured;
  const number = status?.number;
  const selected = settings.templates.find((t) => t.id === settings.greeting_template_id) ?? null;
  const preview = previewGreeting(settings, selected?.id ?? null);
  const hasStarter = settings.templates.some((t) => t.name === settings.starter_template_name);
  const selectedStatus = selected ? TEMPLATE_STATUS[selected.status] : undefined;
  const busy = update.isPending;

  return (
    <SettingsSectionCard title="WhatsApp" description="Welcome new website enquiries on WhatsApp" scope="organization">
      <div className="space-y-4 text-[13px]">
        {/* Connection */}
        {!settings.configured ? (
          <p className="rounded-xl bg-gray-50 px-4 py-3 text-[12px] text-gray-600">
            WhatsApp isn&apos;t connected. Add the WhatsApp keys to the server&apos;s environment to turn it on.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-gray-600">
            <span className={`h-2 w-2 rounded-full ${number?.error ? "bg-amber-500" : "bg-[#16A34A]"}`} aria-hidden />
            <span className="font-semibold text-dash-dark">
              {number?.display_phone_number ?? "Connected"}
            </span>
            {number?.verified_name && <span>· {number.verified_name}</span>}
            {number?.quality_rating && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  QUALITY_STYLES[number.quality_rating] ?? "bg-gray-100 text-gray-600"
                }`}
              >
                Quality {number.quality_rating.toLowerCase()}
              </span>
            )}
            {number?.error && <span className="basis-full pl-4 text-amber-700">{number.error}</span>}
          </div>
        )}

        {settings.paused && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-800">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <p className="flex-1">
              Welcome messages are paused{settings.paused_reason ? `: ${settings.paused_reason}` : "."}
            </p>
            {settings.can_manage && (
              <button
                type="button"
                disabled={busy}
                onClick={() => save({ resume: true }, "Welcome messages resumed")}
                className="rounded-full bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
              >
                Resume
              </button>
            )}
          </div>
        )}

        {/* Main switch */}
        <div className="flex items-center gap-4 rounded-xl border border-gray-100 p-4">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 font-bold text-dash-dark">
              Message new website enquiries on WhatsApp
              <SettingHint id="whatsapp-greeting" label="WhatsApp welcome" info={{ what: "Sends new website leads who gave a phone number a short WhatsApp welcome from P23's number.", how: "Daily cap, cooldown and lead age are under Business rules → Outreach limits." }} />
            </p>
            <p className="mt-1 text-[12px] text-gray-500">
              When someone fills in a form on the website, they get a short WhatsApp message inviting them to reply.
            </p>
            {!settings.can_manage && (
              <p className="mt-1 text-[11px] text-gray-400">Only owners, admins and supervisors can change this.</p>
            )}
          </div>
          <Switch
            label="Message new website enquiries on WhatsApp"
            checked={settings.greeting_enabled}
            disabled={!canEdit || busy}
            onChange={(next) =>
              save({ greeting_enabled: next }, next ? "WhatsApp welcome turned on" : "WhatsApp welcome turned off")
            }
          />
        </div>

        {/* Template */}
        {settings.configured && (
          <div className="rounded-xl border border-gray-100 p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 font-bold text-dash-dark">
                Message
                <SettingHint id="whatsapp-template" label="Welcome template" info={{ what: "The Meta-approved template used for the welcome.", how: "WhatsApp only allows approved templates to start a conversation; edits need Meta's approval again." }} />
              </p>
              {settings.can_manage && (
                <button
                  type="button"
                  onClick={() =>
                    sync.mutate(undefined, {
                      onSuccess: () => toast.success("Templates refreshed"),
                      onError: (error) => toast.error(errorText(error, "Couldn't refresh templates.")),
                    })
                  }
                  disabled={sync.isPending}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-dash-dark disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw size={12} className={sync.isPending ? "animate-spin" : ""} />
                  Refresh from Meta
                </button>
              )}
            </div>

            {settings.templates.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <SearchableSelect
                  aria-label="Welcome template"
                  value={settings.greeting_template_id != null ? String(settings.greeting_template_id) : ""}
                  disabled={!canEdit || busy}
                  placeholder="Choose a template…"
                  onChange={(val) => save({ greeting_template_id: val ? Number(val) : null })}
                  options={[
                    { value: "", label: "Choose a template…" },
                    ...settings.templates.map((t) => ({
                      value: String(t.id),
                      label: `${humanTemplateName(t.name)} (${t.language})${t.status !== "APPROVED" ? ` · ${t.status.toLowerCase()}` : ""}`,
                    })),
                  ]}
                  className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] disabled:opacity-60"
                />
                {selectedStatus && (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${selectedStatus.className}`}>
                    {selectedStatus.label}
                  </span>
                )}
              </div>
            )}

            {selected?.rejected_reason && (
              <p className="mt-2 text-[12px] text-red-600">Meta: {selected.rejected_reason}</p>
            )}
            {selected && !selected.sendable && selected.status === "APPROVED" && (
              <p className="mt-2 text-[12px] text-amber-700">
                This template needs an image, video or link value, so it can&apos;t be sent automatically. Pick another.
              </p>
            )}

            {!hasStarter && settings.can_manage && (
              <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2.5 text-[12px] text-gray-600">
                <p>
                  {settings.templates.length === 0 ? "No templates yet. " : ""}
                  We can submit a ready-made P23 welcome for Meta&apos;s approval (usually minutes, at most a day).
                </p>
                <button
                  type="button"
                  disabled={createStarter.isPending}
                  onClick={() =>
                    createStarter.mutate(undefined, {
                      onSuccess: () => toast.success("Starter template sent to Meta for approval"),
                      onError: (error) => toast.error(errorText(error, "Couldn't create the starter template.")),
                    })
                  }
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-dash-dark px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-60 cursor-pointer"
                >
                  {createStarter.isPending && <Loader2 size={12} className="animate-spin" />}
                  Create P23 starter template
                </button>
              </div>
            )}

            {selected && selected.variable_count > 0 && (
              <div className="mt-4 space-y-2">
                {Array.from({ length: selected.variable_count }, (_, i) => i + 1).map((n) => (
                  <label key={n} className="flex items-center gap-2">
                    <span className="w-10 shrink-0 font-mono text-[11px] text-gray-400">{`{{${n}}}`}</span>
                    <SearchableSelect
                      aria-label={`Value for {{${n}}}`}
                      value={mappedField(settings.greeting_variable_map, n)}
                      disabled={!canEdit || busy}
                      onChange={(val) =>
                        save({
                          greeting_variable_map: {
                            ...Object.fromEntries(
                              Array.from({ length: selected.variable_count }, (_, j) => [
                                String(j + 1),
                                mappedField(settings.greeting_variable_map, j + 1),
                              ]),
                            ),
                            [String(n)]: val,
                          },
                        })
                      }
                      options={settings.variable_fields.map((f) => ({
                        value: f.key,
                        label: f.label,
                      }))}
                      className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] disabled:opacity-60"
                    />
                  </label>
                ))}
              </div>
            )}

            {preview && (
              <div className="mt-4 rounded-xl bg-[#EFEAE2] p-3" aria-label="Message preview">
                <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-white px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap shadow-sm">
                  {preview}
                  {selected && selected.buttons.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-gray-100 pt-2">
                      {selected.buttons.map((b) => (
                        <span key={b} className="text-[11.5px] font-medium text-[#128C7E]">
                          {b}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <p className="mt-1.5 text-[10.5px] text-gray-500">Preview with a sample lead.</p>
              </div>
            )}
          </div>
        )}

        {/* More */}
        {settings.configured && (
          <div className="rounded-xl border border-gray-100">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className="flex w-full items-center justify-between px-4 py-3 text-[12px] font-semibold text-gray-600 cursor-pointer"
            >
              More options
              <ChevronDown size={14} className={`transition-transform ${showMore ? "rotate-180" : ""}`} />
            </button>
            {showMore && (
              <div className="space-y-4 border-t border-gray-100 px-4 py-3">
                <div>
                  <p className="flex items-center gap-1.5 text-[12px] font-semibold text-dash-dark">
                    Send the welcome for
                    <SettingHint id="whatsapp-sources" label="Welcome sources" info={{ what: "Which kinds of website lead get the welcome.", how: "Untick a form (for example downloads) to greet only people who asked to talk." }} />
                  </p>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {settings.sources.map((source) => {
                      const on = settings.greeting_sources.includes(source.key);
                      return (
                        <label key={source.key} className="flex items-center gap-2 text-[12px] text-gray-700">
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={!canEdit || busy || (on && settings.greeting_sources.length === 1)}
                            onChange={() =>
                              save({
                                greeting_sources: on
                                  ? settings.greeting_sources.filter((k) => k !== source.key)
                                  : [...settings.greeting_sources, source.key],
                              })
                            }
                            className="accent-[#16A34A]"
                          />
                          {source.label}
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <p className="flex flex-1 items-center gap-1.5 text-[12px] text-gray-700">
                    Email the assigned rep when a lead replies on WhatsApp
                    <SettingHint id="whatsapp-notify" label="Reply alerts" info={{ what: "Emails the lead's rep when the lead replies on WhatsApp.", how: "Further replies in the same chat don't alert again during the quiet period (Business rules → Outreach limits)." }} />
                  </p>
                  <Switch
                    label="Email the assigned rep when a lead replies"
                    checked={settings.notify_rep_on_reply}
                    disabled={!canEdit || busy}
                    onChange={(next) => save({ notify_rep_on_reply: next })}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {status && settings.configured && (
          <p className="text-[11.5px] text-gray-500">
            {status.stats.welcomes_today} welcome{status.stats.welcomes_today === 1 ? "" : "s"} sent today ·{" "}
            {status.stats.welcomes_7d} this week · {status.stats.replies_7d} repl
            {status.stats.replies_7d === 1 ? "y" : "ies"} this week
          </p>
        )}
      </div>
    </SettingsSectionCard>
  );
}
