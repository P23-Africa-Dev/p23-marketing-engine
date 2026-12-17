"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Check } from "lucide-react";
import { toast } from "sonner";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import {
  errorMessage,
  Field,
  FormActions,
  inputClass,
  PanelError,
  PanelLoading,
  RoleBadge,
  SALES_ENGINE_ACCOUNT_KEY,
  SettingsButton,
  tokenOrThrow,
  useCanManageWorkspace,
  useSalesEngineAccount,
  useReportUnsaved,
} from "@/components/settings/settings-ui";
import { updateCurrentOrganization, type SalesEngineAuthOrganization } from "@/lib/api/sales-engine-native-auth";
import { setSalesEngineSession } from "@/lib/sales-engine/session";

export function OrganizationPanel() {
  const queryClient = useQueryClient();
  const account = useSalesEngineAccount();
  const canManage = useCanManageWorkspace();
  const current = account.data?.current_organization;
  const organizations = account.data?.organizations ?? [];
  const [orgName, setOrgName] = useState<string | null>(null);
  const currentName = orgName ?? current?.name ?? "";
  const dirty = orgName !== null && orgName.trim().length >= 2 && orgName.trim() !== (current?.name ?? "");
  useReportUnsaved("organisation", dirty);

  const save = useMutation({
    mutationFn: () => updateCurrentOrganization(tokenOrThrow(), { name: currentName.trim() || current?.name }),
    onSuccess: () => {
      toast.success("Organisation saved.");
      setOrgName(null);
      void queryClient.invalidateQueries({ queryKey: SALES_ENGINE_ACCOUNT_KEY });
    },
    onError: (error) => toast.error(errorMessage(error, "Could not save the organisation.")),
  });

  function switchOrganization(org: SalesEngineAuthOrganization) {
    setSalesEngineSession(tokenOrThrow(), org.id);
    toast.success(`Switched to ${org.name}.`);
    window.location.reload();
  }

  return (
    <SettingsSectionCard
      title="Organisation"
      description="Your workspace's name, shown to your team and in invitations"
      scope="organization"
    >
      {account.isLoading ? (
        <PanelLoading />
      ) : account.isError ? (
        <PanelError error={account.error} what="the organisation" onRetry={() => void account.refetch()} />
      ) : (
        <div className="flex flex-col gap-6">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (dirty) save.mutate();
            }}
          >
            <div className="sm:max-w-[calc(50%-0.5rem)]">
              <Field
                label="Organisation name"
                htmlFor="settings-org-name"
                info={{
                  what: "Your workspace's name.",
                  how: "Shown to your team, in invitations and in email signatures that use it. Changing it doesn't affect data.",
                }}
                hint={canManage ? undefined : "Only owners and admins can rename the organisation."}
              >
                <input
                  id="settings-org-name"
                  className={inputClass}
                  value={currentName}
                  placeholder="Organisation name"
                  maxLength={120}
                  disabled={!canManage}
                  onChange={(event) => setOrgName(event.target.value)}
                />
              </Field>
            </div>
            {canManage ? (
              <FormActions>
                {dirty ? (
                  <SettingsButton variant="secondary" onClick={() => setOrgName(null)}>
                    Cancel
                  </SettingsButton>
                ) : null}
                <SettingsButton type="submit" disabled={!dirty} loading={save.isPending}>
                  Save organisation
                </SettingsButton>
              </FormActions>
            ) : null}
          </form>

          {organizations.length > 1 ? (
            <div>
              <p className="text-[13px] font-bold text-dash-dark">Your workspaces</p>
              <p className="mt-1 text-[12px] text-gray-500">Switch to another organisation you belong to.</p>
              <ul className="mt-3 divide-y divide-black/5 rounded-xl border border-gray-100">
                {organizations.map((org) => {
                  const isCurrent = org.id === current?.id;
                  return (
                    <li key={org.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-dash-dark">{org.name}</span>
                        {org.role ? <RoleBadge role={org.role} /> : null}
                      </span>
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700">
                          <Check size={14} />
                          Current
                        </span>
                      ) : (
                        <SettingsButton
                          variant="secondary"
                          className="h-8 px-3 text-[12px]"
                          onClick={() => switchOrganization(org)}
                        >
                          <ArrowLeftRight size={13} />
                          Switch
                        </SettingsButton>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </SettingsSectionCard>
  );
}
