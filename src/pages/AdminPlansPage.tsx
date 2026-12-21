import { AppLayout } from "@/components/AppLayout";
import { LoadingState } from "@/components/LoadingState";
import { PageHeader } from "@/components/PageHeader";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { AdminFundsPlansBlock } from "@/components/admin/AdminFundsPlansBlock";
import { AdminLegalCard } from "@/components/admin/AdminLegalCard";
import { AdminSuppressionsCard } from "@/components/admin/AdminSuppressionsCard";
import { AdminPublicLinksCard } from "@/components/admin/AdminPublicLinks";
import { AdminSignupLinksCard } from "@/components/admin/AdminSignupLinks";
import { NewFundsWithoutPlanCard, NewStartupsCard, PeopleWithoutOrganizationCard, SignupSettingsCard, SignupSummaryCard, TurnstileCard } from "@/components/admin/AdminSignupBlocks";
import { AiCreditsPlansCard } from "@/components/admin/AiCreditsPlansCard";
import { FundAiCreditsCard } from "@/components/admin/FundAiCreditsCard";
import { InvitationSettingsCard } from "@/components/admin/InvitationSettingsCard";
import { AiGlobalCard, PilotSettingsCard, SeatSettingsCard } from "@/components/admin/PlatformSettingsCards";
import { useAuth } from "@/contexts/AuthContext";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { PLATFORM_SETTINGS_NAME } from "@/lib/plans";

const PLAN_BLOCKS = ["registro", "fondos", "enlaces", "startups", "seats", "ajustes", "invitaciones", "legales"] as const;

// Ajustes de la plataforma (spec mvp-planes-seats-y-cobros 5; antes "Planes y cobros", nombre provisional hasta ADM-09): versión mínima. Solo admin; el servidor responde 403 a cualquier otro rol.
// Basic está liberado y sin vencimiento: no hay prueba, solo lectura ni lista de startups sin fuente de plan.
export default function AdminPlansPage() {
  const { isAdmin, loading } = useAuth();
  useSectionAnchor(PLAN_BLOCKS, !loading && isAdmin);
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container space-y-6">
        <PageHeader title={PLATFORM_SETTINGS_NAME} subtitle="Registro, enlaces, topes de conexión, cobertura Premium y ajustes globales. Cada cambio pide un motivo y queda registrado." />

        <AnchorBlock id="registro" label="Registro" className="space-y-6">
          <SignupSummaryCard />
          <SignupSettingsCard />
          <TurnstileCard />
        </AnchorBlock>
        <AnchorBlock id="fondos" label="Fondos y planes" className="space-y-6">
          <AdminFundsPlansBlock />
          <NewFundsWithoutPlanCard />
        </AnchorBlock>
        <AnchorBlock id="enlaces" label="Enlaces" className="space-y-6">
          <AdminPublicLinksCard />
          <AdminSignupLinksCard />
        </AnchorBlock>
        <AnchorBlock id="startups" label="Startups nuevas y personas sin organización">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <NewStartupsCard />
            <PeopleWithoutOrganizationCard />
          </div>
        </AnchorBlock>
        <AnchorBlock id="seats" label="Cobertura Premium y piloto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SeatSettingsCard />
            <PilotSettingsCard />
          </div>
        </AnchorBlock>
        <AnchorBlock id="ajustes" label="Ajustes globales de IA" className="space-y-6">
          <AiGlobalCard />
          <AiCreditsPlansCard />
          <FundAiCreditsCard />
        </AnchorBlock>
        <AnchorBlock id="invitaciones" label="Invitaciones">
          <InvitationSettingsCard />
        </AnchorBlock>
        <AnchorBlock id="legales" label="Textos legales" className="space-y-6">
          <AdminLegalCard />
          <AdminSuppressionsCard />
        </AnchorBlock>
      </div>
    </AppLayout>
  );
}
