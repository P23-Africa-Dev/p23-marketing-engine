"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, Save } from "lucide-react";
import { toast } from "sonner";
import { Toggle } from "@/components/ui/toggle";
import { ErrorState } from "@/components/ui/error-state";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import {
  useCrmAutomationSettings,
  useUpdateCrmAutomationSettings,
} from "@/hooks/use-crm-automation";
import {
  automationSettingsSchema,
  type AutomationSettings,
} from "@/lib/api/contracts/crm-automation";

const DEFAULT_SETTINGS: AutomationSettings = {
  inactivity_threshold_days: 7,
  reminder_lead_hours: 2,
  overdue_escalation_enabled: true,
  hot_triggers: {
    repeated_enquiry: true,
    meeting_requested: true,
    quote_requested: true,
  },
  recovery_min_days: 30,
  recovery_max_days: 60,
  recovery_auto_task_enabled: true,
};

export function AutomationSettingsForm() {
  const { canManageAutomationSettings } = useCrmPermissions();
  const { data, isLoading, isError, refetch } = useCrmAutomationSettings(
    canManageAutomationSettings,
  );
  const updateSettings = useUpdateCrmAutomationSettings();

  const [form, setForm] = useState<AutomationSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  if (!canManageAutomationSettings) {
    return (
      <div className="se-surface bg-white rounded-[24px] p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <ShieldAlert size={22} />
        </div>
        <h3 className="text-[16px] font-bold text-[#0B1215]">Admin Access Required</h3>
        <p className="mt-1 text-[13px] text-gray-500 max-w-md mx-auto">
          Only organization Owners and Admins can modify CRM automation thresholds and recovery rules.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="se-surface bg-white rounded-[24px] p-6 space-y-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-16 rounded-xl bg-gray-100" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Could not load automation settings"
        onRetry={() => void refetch()}
      />
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (form.recovery_min_days >= form.recovery_max_days) {
      toast.error("Recovery minimum days must be less than maximum days.");
      return;
    }
    const parsed = automationSettingsSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Invalid settings");
      return;
    }
    try {
      await updateSettings.mutateAsync(parsed.data);
      toast.success("Automation settings saved");
    } catch {
      toast.error("Failed to save automation settings");
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="se-surface bg-white rounded-[24px] p-6 space-y-6 text-[#070b16]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <h2 className="text-[17px] font-bold text-[#0B1215]">CRM Automation Rules</h2>
          <p className="text-[12px] text-gray-500">
            Configure inactivity alerts, follow-up escalations, hot lead triggers, and lost lead recovery windows.
          </p>
        </div>
        <button
          type="submit"
          disabled={updateSettings.isPending}
          className="se-primary inline-flex items-center gap-2 px-5 py-2 text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
        >
          <Save size={14} />
          {updateSettings.isPending ? "Saving…" : "Save Settings"}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Inactivity & Reminders */}
        <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-4">
          <h3 className="text-[13px] font-bold text-[#0B1215]">Inactivity &amp; Follow-Ups</h3>

          <label className="block">
            <span className="text-[12px] font-semibold text-gray-600">
              Inactivity Alert Threshold (days)
            </span>
            <input
              type="number"
              min={1}
              max={90}
              value={form.inactivity_threshold_days}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  inactivity_threshold_days: Number(e.target.value) || 7,
                }))
              }
              className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-[13px]"
            />
          </label>

          <label className="block">
            <span className="text-[12px] font-semibold text-gray-600">
              Reminder Lead Time (hours before due)
            </span>
            <input
              type="number"
              min={1}
              max={72}
              value={form.reminder_lead_hours}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  reminder_lead_hours: Number(e.target.value) || 2,
                }))
              }
              className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-[13px]"
            />
          </label>

          <div className="flex items-center justify-between pt-2">
            <div>
              <p className="text-[12px] font-semibold text-[#0B1215]">Overdue Escalation</p>
              <p className="text-[11px] text-gray-500">
                Notify managers when follow-up tasks stay overdue
              </p>
            </div>
            <Toggle
              enabled={form.overdue_escalation_enabled}
              onToggle={() =>
                setForm((f) => ({
                  ...f,
                  overdue_escalation_enabled: !f.overdue_escalation_enabled,
                }))
              }
            />
          </div>
        </div>

        {/* Hot Lead Triggers */}
        <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-3">
          <h3 className="text-[13px] font-bold text-[#0B1215]">Hot Lead Triggers</h3>
          <p className="text-[11px] text-gray-500">
            Automatically flag leads as Hot when any selected signal occurs.
          </p>

          {(
            [
              ["repeated_enquiry", "Repeated Enquiry (2+ enquiries in 24h)"],
              ["meeting_requested", "Meeting Requested"],
              ["quote_requested", "Quote / Proposal Requested"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 cursor-pointer"
            >
              <span className="text-[12px] font-medium text-[#0B1215]">{label}</span>
              <input
                type="checkbox"
                checked={form.hot_triggers[key]}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    hot_triggers: { ...f.hot_triggers, [key]: e.target.checked },
                  }))
                }
                className="h-4 w-4 accent-[#022228] cursor-pointer"
              />
            </label>
          ))}
        </div>

        {/* Lost Lead Recovery Window */}
        <div className="md:col-span-2 rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-4">
          <h3 className="text-[13px] font-bold text-[#0B1215]">Lost Lead Recovery Window</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-[12px] font-semibold text-gray-600">
                Minimum Days Since Lost
              </span>
              <input
                type="number"
                min={7}
                max={180}
                value={form.recovery_min_days}
                onChange={(e) =>
                  setForm((f) => ({ ...f, recovery_min_days: Number(e.target.value) || 30 }))
                }
                className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-semibold text-gray-600">
                Maximum Days Since Lost
              </span>
              <input
                type="number"
                min={14}
                max={365}
                value={form.recovery_max_days}
                onChange={(e) =>
                  setForm((f) => ({ ...f, recovery_max_days: Number(e.target.value) || 60 }))
                }
                className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-[13px]"
              />
            </label>
          </div>
          <div className="flex items-center justify-between pt-1">
            <div>
              <p className="text-[12px] font-semibold text-[#0B1215]">
                Auto-Create Recovery Follow-Up Task
              </p>
              <p className="text-[11px] text-gray-500">
                Automatically schedule a 24h recovery task when a rep starts lead recovery
              </p>
            </div>
            <Toggle
              enabled={form.recovery_auto_task_enabled}
              onToggle={() =>
                setForm((f) => ({
                  ...f,
                  recovery_auto_task_enabled: !f.recovery_auto_task_enabled,
                }))
              }
            />
          </div>
        </div>
      </div>
    </form>
  );
}
