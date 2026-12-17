"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import {
  errorMessage,
  Field,
  FormActions,
  inputClass,
  PanelError,
  PanelLoading,
  SALES_ENGINE_ACCOUNT_KEY,
  SettingsButton,
  tokenOrThrow,
  useSalesEngineAccount,
  useReportUnsaved,
} from "@/components/settings/settings-ui";
import { updateSalesEngineProfile } from "@/lib/api/sales-engine-native-auth";
import { resolveAvatarSrc } from "@/lib/avatar";
import { useAuthStore } from "@/store/auth";

export function ProfilePanel() {
  const queryClient = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);
  const account = useSalesEngineAccount();
  const user = account.data?.user;
  const [name, setName] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const currentName = name ?? user?.name ?? "";

  const profile = useMutation({
    mutationFn: (file?: File) =>
      updateSalesEngineProfile(tokenOrThrow(), { name: currentName.trim() || user?.name, avatar: file }),
    onSuccess: (saved, file) => {
      setUser({ id: saved.id, name: saved.name, email: saved.email, avatar: saved.avatar_url ?? null, active_company: null });
      toast.success(file ? "Photo updated." : "Profile saved.");
      setName(null);
      void queryClient.invalidateQueries({ queryKey: SALES_ENGINE_ACCOUNT_KEY });
    },
    onError: (error) => toast.error(errorMessage(error, "Could not save the profile.")),
  });

  const dirty = name !== null && name.trim() !== (user?.name ?? "") && name.trim() !== "";
  useReportUnsaved("profile", dirty);

  return (
    <SettingsSectionCard title="Profile" description="How you appear to your team and on CRM activity" scope="personal">
      {account.isLoading ? (
        <PanelLoading />
      ) : account.isError ? (
        <PanelError error={account.error} what="your profile" onRetry={() => void account.refetch()} />
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (dirty) profile.mutate(undefined);
          }}
        >
          <div className="flex items-center gap-4">
            <img
              src={resolveAvatarSrc(user?.avatar_url)}
              alt="Profile photo"
              width={64}
              height={64}
              className="size-16 shrink-0 rounded-full bg-gray-100 object-cover text-[0px] ring-1 ring-black/5"
            />
            <div className="flex flex-col gap-1">
              <SettingsButton
                variant="secondary"
                className="h-9 self-start"
                loading={profile.isPending && profile.variables !== undefined}
                onClick={() => fileInput.current?.click()}
              >
                <Camera size={14} />
                Change photo
              </SettingsButton>
              <p className="text-[11px] text-gray-500">JPG or PNG, square works best.</p>
            </div>
            <input
              ref={fileInput}
              className="hidden"
              type="file"
              accept="image/*"
              aria-label="Profile photo"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) profile.mutate(file);
                event.target.value = "";
              }}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="settings-profile-name">
              <input
                id="settings-profile-name"
                className={inputClass}
                value={currentName}
                placeholder="Your name"
                autoComplete="name"
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field label="Email" htmlFor="settings-profile-email" hint="Used to sign in. Contact an admin to change it.">
              <input id="settings-profile-email" className={inputClass} value={user?.email ?? ""} disabled readOnly />
            </Field>
          </div>

          <FormActions>
            {dirty ? (
              <SettingsButton variant="secondary" onClick={() => setName(null)}>
                Cancel
              </SettingsButton>
            ) : null}
            <SettingsButton type="submit" disabled={!dirty} loading={profile.isPending && profile.variables === undefined}>
              Save profile
            </SettingsButton>
          </FormActions>
        </form>
      )}
    </SettingsSectionCard>
  );
}
