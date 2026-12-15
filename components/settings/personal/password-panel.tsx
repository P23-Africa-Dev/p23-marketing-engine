"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { changePasswordSchema, type ChangePasswordValues } from "@/components/forms/set-new-password-form";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import { Field, FormActions, inputClass, SettingsButton, tokenOrThrow } from "@/components/settings/settings-ui";
import { changeSalesEnginePassword, SalesEngineAuthError } from "@/lib/api/sales-engine-native-auth";

export function PasswordPanel() {
  const [saving, setSaving] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema) });

  async function onSubmit(values: ChangePasswordValues) {
    setSaving(true);
    try {
      const response = await changeSalesEnginePassword(tokenOrThrow(), values);
      toast.success(response.message || "Password changed.");
      reset();
    } catch (error) {
      toast.error(error instanceof SalesEngineAuthError ? error.message : "Could not change the password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSectionCard title="Password" description="Change the password you use to sign in" scope="personal">
      <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)}>
        <div className="sm:max-w-[calc(50%-0.5rem)]">
          <Field label="Current password" htmlFor="settings-current-password" error={errors.current_password?.message}>
            <input
              id="settings-current-password"
              type="password"
              autoComplete="current-password"
              className={inputClass}
              {...register("current_password")}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="New password"
            htmlFor="settings-new-password"
            error={errors.password?.message}
            hint="At least 8 characters, with a letter and a number."
          >
            <input
              id="settings-new-password"
              type="password"
              autoComplete="new-password"
              className={inputClass}
              {...register("password")}
            />
          </Field>
          <Field
            label="Confirm new password"
            htmlFor="settings-confirm-password"
            error={errors.password_confirmation?.message}
          >
            <input
              id="settings-confirm-password"
              type="password"
              autoComplete="new-password"
              className={inputClass}
              {...register("password_confirmation")}
            />
          </Field>
        </div>
        <FormActions>
          <SettingsButton type="submit" loading={saving}>
            Change password
          </SettingsButton>
        </FormActions>
      </form>
    </SettingsSectionCard>
  );
}
