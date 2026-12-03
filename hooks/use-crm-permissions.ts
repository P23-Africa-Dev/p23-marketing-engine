"use client";

import { useMemo } from "react";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";

export function useCrmPermissions() {
  const { user: currentUser, isAdminOrOwner } = useCurrentUser();
  const storedUser = useAuthStore((s) => s.user);
  const { role: companyRole } = getActiveCompanyContext(storedUser);

  return useMemo(() => {
    const resolvedRole = (
      currentUser?.role ??
      companyRole ??
      storedUser?.access_role ??
      "member"
    ).toLowerCase();

    const isOwner = resolvedRole === "owner";
    const isAdmin = resolvedRole === "admin" || isOwner || isAdminOrOwner;
    const isSupervisor = resolvedRole === "supervisor";
    const isManager = isAdmin || isSupervisor;

    return {
      role: resolvedRole,
      currentUserId: currentUser?.id ?? (storedUser?.id != null ? Number(storedUser.id) : null),
      currentUserName: currentUser?.name ?? storedUser?.name ?? "User",
      isAdmin,
      isManager,
      canReassignLeads: isManager,
      canBulkDelete: isAdmin,
      canManageAutomationSettings: isAdmin,
      canViewAllRepsAnalytics: isManager,
    };
  }, [currentUser, isAdminOrOwner, companyRole, storedUser]);
}
