import WorkspaceSettings from "@/components/settings/workspace-settings";

/** Mailbox OAuth consent returns here (see EmailAccountOAuthController). */
export default function EmailAccountsSettingsPage() {
  return <WorkspaceSettings focusSection="email-accounts" />;
}
