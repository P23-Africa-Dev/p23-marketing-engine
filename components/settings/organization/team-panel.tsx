"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Send, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  errorMessage,
  Field,
  inputClass,
  PanelError,
  PanelLoading,
  RoleBadge,
  SettingsButton,
  tokenOrThrow,
  useCanManageWorkspace,
  useSalesEngineAccount,
} from "@/components/settings/settings-ui";
import {
  inviteOrganizationMember,
  listOrganizationInvitations,
  listOrganizationMembers,
  removeOrganizationMember,
  resendOrganizationInvitation,
  revokeOrganizationInvitation,
  updateOrganizationMember,
} from "@/lib/api/sales-engine-native-auth";
import { resolveAvatarSrc } from "@/lib/avatar";

const MEMBERS_KEY = ["sales-engine-members"] as const;
const INVITATIONS_KEY = ["sales-engine-invitations"] as const;

function formatDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** A text button that asks once more before doing something that can't be undone. */
function ConfirmAction({
  label,
  confirmLabel,
  pending,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        className="text-[12px] font-semibold text-red-600 hover:underline cursor-pointer"
        onClick={() => setAsking(true)}
      >
        {label}
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        className="rounded-lg bg-red-600 px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
        onClick={onConfirm}
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        className="text-[12px] font-semibold text-gray-500 hover:underline cursor-pointer"
        onClick={() => setAsking(false)}
      >
        Cancel
      </button>
    </span>
  );
}

export function TeamPanel() {
  const queryClient = useQueryClient();
  const account = useSalesEngineAccount();
  const members = useQuery({ queryKey: MEMBERS_KEY, queryFn: () => listOrganizationMembers(tokenOrThrow()) });
  const invitations = useQuery({ queryKey: INVITATIONS_KEY, queryFn: () => listOrganizationInvitations(tokenOrThrow()) });
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");
  const myId = account.data?.user.id;
  const canManage = useCanManageWorkspace();

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: MEMBERS_KEY });
    void queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
  };
  const onError = (fallback: string) => (error: unknown) => toast.error(errorMessage(error, fallback));

  const invite = useMutation({
    mutationFn: () => inviteOrganizationMember(tokenOrThrow(), { email: inviteEmail.trim(), role: inviteRole }),
    onSuccess: () => {
      setInviteEmail("");
      toast.success("Invitation sent.");
      refresh();
    },
    onError: onError("Could not send the invitation."),
  });
  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: number; role: "admin" | "member" }) => updateOrganizationMember(tokenOrThrow(), id, role),
    onSuccess: refresh,
    onError: onError("Could not change the role."),
  });
  const removeMember = useMutation({
    mutationFn: (id: number) => removeOrganizationMember(tokenOrThrow(), id),
    onSuccess: () => {
      toast.success("Member removed.");
      refresh();
    },
    onError: onError("Could not remove the member."),
  });
  const resend = useMutation({
    mutationFn: (id: number) => resendOrganizationInvitation(tokenOrThrow(), id),
    onSuccess: () => {
      toast.success("Invitation resent.");
      refresh();
    },
    onError: onError("Could not resend the invitation."),
  });
  const revoke = useMutation({
    mutationFn: (id: number) => revokeOrganizationInvitation(tokenOrThrow(), id),
    onSuccess: () => {
      toast.success("Invitation revoked.");
      refresh();
    },
    onError: onError("Could not revoke the invitation."),
  });

  const memberList = members.data ?? [];
  const invitationList = invitations.data ?? [];

  return (
    <SettingsSectionCard
      title="Team"
      description="Invite people and manage who has access to this workspace"
      scope="organization"
    >
      <div className="flex flex-col gap-6">
        {/* Invite */}
        {canManage ? (
          <form
            className="rounded-xl border border-gray-100 bg-gray-50/60 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              invite.mutate();
            }}
          >
            <p className="flex items-center gap-2 text-[13px] font-bold text-dash-dark">
              <UserPlus size={15} />
              Invite someone
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
              <Field label="Email address" htmlFor="settings-invite-email">
                <input
                  id="settings-invite-email"
                  type="email"
                  required
                  placeholder="name@company.com"
                  className={inputClass}
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                />
              </Field>
              <Field
                label="Role"
                htmlFor="settings-invite-role"
                info={{ what: "What the invited person can do.", how: "Admins manage settings, business rules and the team. Members use the workspace and can view settings, but not change them." }}
              >
                <SearchableSelect
                  id="settings-invite-role"
                  className={inputClass}
                  value={inviteRole}
                  onChange={(val) => setInviteRole(val as "admin" | "member")}
                  options={[
                    { value: "member", label: "Member" },
                    { value: "admin", label: "Admin" },
                  ]}
                />
              </Field>
              <SettingsButton type="submit" loading={invite.isPending}>
                <Send size={14} />
                Send invite
              </SettingsButton>
            </div>
            <p className="mt-2 text-[11px] text-gray-500">
              Admins can manage settings and the team. Members can use the workspace.
            </p>
          </form>
        ) : (
          <p className="rounded-xl border border-gray-100 bg-gray-50/60 px-4 py-3 text-[12px] text-gray-500">
            Only owners and admins can invite people or change who has access.
          </p>
        )}

        {/* Members */}
        <div>
          <p className="text-[13px] font-bold text-dash-dark">
            Members{members.isSuccess ? <span className="font-medium text-gray-400"> · {memberList.length}</span> : null}
          </p>
          {members.isLoading ? (
            <PanelLoading />
          ) : members.isError ? (
            <div className="mt-3">
              <PanelError error={members.error} what="members" onRetry={() => void members.refetch()} />
            </div>
          ) : memberList.length === 0 ? (
            <p className="mt-2 text-[12px] text-gray-500">No members yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-black/5 rounded-xl border border-gray-100">
              {memberList.map((member) => {
                const isMe = member.id === myId;
                const nextRole = member.role === "admin" ? "member" : "admin";
                return (
                  <li key={member.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="flex min-w-0 items-center gap-3">
                      <img
                        src={resolveAvatarSrc(member.avatar_url)}
                        alt=""
                        width={32}
                        height={32}
                        className="size-8 shrink-0 rounded-full bg-gray-100 object-cover"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-semibold text-dash-dark">{member.name || member.email}</span>
                          {isMe ? <span className="text-[11px] font-medium text-gray-400">(you)</span> : null}
                          <RoleBadge role={member.role} />
                        </span>
                        {member.name && member.email ? (
                          <span className="block truncate text-[12px] text-gray-500">{member.email}</span>
                        ) : null}
                      </span>
                    </span>
                    {canManage && !isMe && member.role !== "owner" ? (
                      <span className="flex shrink-0 items-center gap-4 pl-11 sm:pl-0">
                        <button
                          type="button"
                          disabled={changeRole.isPending}
                          className="text-[12px] font-semibold text-gray-700 hover:underline disabled:opacity-50 cursor-pointer"
                          onClick={() => changeRole.mutate({ id: member.id, role: nextRole })}
                        >
                          Make {nextRole}
                        </button>
                        <ConfirmAction
                          label="Remove"
                          confirmLabel="Remove member"
                          pending={removeMember.isPending}
                          onConfirm={() => removeMember.mutate(member.id)}
                        />
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Pending invitations */}
        <div>
          <p className="text-[13px] font-bold text-dash-dark">
            Pending invitations
            {invitations.isSuccess ? <span className="font-medium text-gray-400"> · {invitationList.length}</span> : null}
          </p>
          {invitations.isLoading ? (
            <PanelLoading />
          ) : invitations.isError ? (
            <div className="mt-3">
              <PanelError error={invitations.error} what="invitations" onRetry={() => void invitations.refetch()} />
            </div>
          ) : invitationList.length === 0 ? (
            <p className="mt-2 text-[12px] text-gray-500">No invitations waiting to be accepted.</p>
          ) : (
            <ul className="mt-3 divide-y divide-black/5 rounded-xl border border-gray-100">
              {invitationList.map((invitation) => {
                const expires = formatDate(invitation.expires_at);
                return (
                  <li
                    key={invitation.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                        <Mail size={15} />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-semibold text-dash-dark">{invitation.email}</span>
                          <RoleBadge role={invitation.role} />
                        </span>
                        {expires ? <span className="block text-[12px] text-gray-500">Expires {expires}</span> : null}
                      </span>
                    </span>
                    {canManage ? (
                      <span className="flex shrink-0 items-center gap-4 pl-11 sm:pl-0">
                        <button
                          type="button"
                          disabled={resend.isPending}
                          className="text-[12px] font-semibold text-gray-700 hover:underline disabled:opacity-50 cursor-pointer"
                          onClick={() => resend.mutate(invitation.id)}
                        >
                          Resend
                        </button>
                        <ConfirmAction
                          label="Revoke"
                          confirmLabel="Revoke invite"
                          pending={revoke.isPending}
                          onConfirm={() => revoke.mutate(invitation.id)}
                        />
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </SettingsSectionCard>
  );
}
