"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";

export default function LegacyLeadDetailRedirect() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id ? String(params.id) : "";

  useEffect(() => {
    if (id) {
      router.replace(`/crm/leads?leadId=${encodeURIComponent(id)}`);
    } else {
      router.replace("/crm/leads");
    }
  }, [id, router]);

  return (
    <div className="se-workspace min-h-screen flex items-center justify-center">
      <p className="text-[13px] text-white/70">Opening lead profile…</p>
    </div>
  );
}
