import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { LoadingState } from "@/components/LoadingState";
import { PageHeader } from "@/components/PageHeader";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { AdminFundsPlansBlock } from "@/components/admin/AdminFundsPlansBlock";
import { AdminPublicLinksCard } from "@/components/admin/AdminPublicLinks";
import { AdminSignupLinksCard } from "@/components/admin/AdminSignupLinks";
import { NewFundsWithoutPlanCard, NewStartupsCard, PeopleWithoutOrganizationCard, SignupSettingsCard, SignupSummaryCard, TurnstileCard } from "@/components/admin/AdminSignupBlocks";
import { AiCreditsPlansCard } from "@/components/admin/AiCreditsPlansCard";
import { InvitationSettingsCard } from "@/components/admin/InvitationSettingsCard";
import { AiGlobalCard, PilotSettingsCard, SeatSettingsCard } from "@/components/admin/PlatformSettingsCards";
import { useAuth } from "@/contexts/AuthContext";

// Planes y cobros (spec mvp-planes-seats-y-cobros 5): versión mínima. Solo admin; el servidor responde 403 a cualquier otro rol.
// Basic está liberado y sin vencimiento: no hay prueba, solo lectura ni lista de startups sin fuente de plan.
export default function AdminPlansPage() {
  const { isAdmin, loading } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-8 py-12 space-y-6">
        <BackLink to="/admin" label="Volver a Ecosistema CloudValley" />
        <PageHeader title="Planes y cobros" subtitle="Registro, enlaces, topes de conexión, seats Premium y ajustes globales. Cada cambio pide un motivo y queda registrado." />

        <SignupSummaryCard />
        <AdminFundsPlansBlock />
        <NewFundsWithoutPlanCard />
        <SignupSettingsCard />
        <TurnstileCard />
        <AdminPublicLinksCard />
        <AdminSignupLinksCard />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <NewStartupsCard />
          <PeopleWithoutOrganizationCard />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SeatSettingsCard />
          <PilotSettingsCard />
        </div>
        <AiGlobalCard />
        <AiCreditsPlansCard />
        <InvitationSettingsCard />
      </div>
    </AppLayout>
  );
}
