import { MobileLeadDetail } from "@/components/mobile/screens/mobile-lead-detail";

export default async function MobileLeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MobileLeadDetail leadId={id} />;
}
