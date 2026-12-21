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
import { useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { PLATFORM_SETTINGS_NAME } from "@/lib/plans";

const PLAN_BLOCKS = ["registro", "fondos", "enlaces", "startups", "seats", "ajustes", "invitaciones", "legales", "no-enviar"] as const;

// D205 (ADM-09): cuatro pestañas en la misma ruta. El valor de la pestaña se deriva de `?bloque=` (sin estado propio).
const PLAN_TABS = [
  { value: "altas", label: "Altas y registro", first: "startups", blocks: ["startups", "registro", "enlaces", "invitaciones"] },
  { value: "planes", label: "Planes y cobertura Premium", first: "fondos", blocks: ["fondos", "seats"] },
  { value: "ia", label: "IA", first: "ajustes", blocks: ["ajustes"] },
  { value: "correos", label: "Correos y legal", first: "legales", blocks: ["legales", "no-enviar"] },
] as const;
const tabOfBlock = (block: string | null) => PLAN_TABS.find((t) => block !== null && (t.blocks as readonly string[]).includes(block))?.value ?? PLAN_TABS[0].value;

// Ajustes de la plataforma (spec mvp-planes-seats-y-cobros 5; antes "Planes y cobros", nombre provisional hasta ADM-09): versión mínima. Solo admin; el servidor responde 403 a cualquier otro rol.
// Basic está liberado y sin vencimiento: no hay prueba, solo lectura ni lista de startups sin fuente de plan.
export default function AdminPlansPage() {
  const { isAdmin, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  const internalChange = useRef(false);
  const active = useSectionAnchor(PLAN_BLOCKS, !loading && isAdmin, internalChange);
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  // Radix con forceMount nunca marca `hidden`: lo ponemos nosotros para que lo inactivo siga montado pero oculto.
  const current = tabOfBlock(active);
  const changeTab = (value: string) => {
    const tab = PLAN_TABS.find((t) => t.value === value);
    if (!tab) return;
    internalChange.current = true;
    const next = new URLSearchParams(params);
    next.set("bloque", tab.first);
    setParams(next, { replace: true });
  };

  return (
    <AppLayout>
      <div className="page-container space-y-6">
        <PageHeader title={PLATFORM_SETTINGS_NAME} subtitle="Altas y registro, planes y cobertura Premium, IA, correos y textos legales. Cada cambio pide un motivo y queda registrado." />

        <Tabs value={current} onValueChange={changeTab} className="space-y-6">
          <div className="overflow-x-auto p-1 scroll-px-2">
            <TabsList className="w-max justify-start">
              {PLAN_TABS.map((t) => (
                <TabsTrigger key={t.value} value={t.value} onFocus={(e) => e.currentTarget.scrollIntoView?.({ inline: "nearest", block: "nearest" })}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="altas" forceMount hidden={current !== "altas"} className="mt-0">
            <div className="space-y-6">
              <AnchorBlock id="startups" label="Pendientes de alta" className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <NewStartupsCard />
                  <PeopleWithoutOrganizationCard />
                </div>
                <NewFundsWithoutPlanCard />
              </AnchorBlock>
              <AnchorBlock id="registro" label="Registro" className="space-y-6">
                <SignupSummaryCard />
                <SignupSettingsCard />
                <TurnstileCard />
              </AnchorBlock>
              <AnchorBlock id="enlaces" label="Enlaces" className="space-y-6">
                <AdminPublicLinksCard />
                <AdminSignupLinksCard />
              </AnchorBlock>
              <AnchorBlock id="invitaciones" label="Invitaciones">
                <InvitationSettingsCard />
              </AnchorBlock>
            </div>
          </TabsContent>

          <TabsContent value="planes" forceMount hidden={current !== "planes"} className="mt-0">
            <div className="space-y-6">
              <AnchorBlock id="fondos" label="Fondos y planes" className="space-y-6">
                <AdminFundsPlansBlock />
              </AnchorBlock>
              <AnchorBlock id="seats" label="Cobertura Premium y piloto">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <SeatSettingsCard />
                  <PilotSettingsCard />
                </div>
              </AnchorBlock>
            </div>
          </TabsContent>

          <TabsContent value="ia" forceMount hidden={current !== "ia"} className="mt-0">
            <div className="space-y-6">
              <AnchorBlock id="ajustes" label="Ajustes globales de IA" className="space-y-6">
                <AiGlobalCard />
                <AiCreditsPlansCard />
                <FundAiCreditsCard />
              </AnchorBlock>
            </div>
          </TabsContent>

          <TabsContent value="correos" forceMount hidden={current !== "correos"} className="mt-0">
            <div className="space-y-6">
              <AnchorBlock id="legales" label="Textos legales" className="space-y-6">
                <AdminLegalCard />
              </AnchorBlock>
              <AnchorBlock id="no-enviar" label="No enviar invitaciones" className="space-y-6">
                <AdminSuppressionsCard />
              </AnchorBlock>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
