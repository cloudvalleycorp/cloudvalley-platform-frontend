import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IntegrationsSection } from "@/components/IntegrationsSection";
import { usePlanUsage } from "@/hooks/usePlanUsage";
import { SHEETS_VISIBLE } from "@/lib/features";
import { MyOrganization } from "@/components/MyOrganization";
import { OrganizationSection } from "@/components/OrganizationSection";
import { ProfileSection } from "@/components/ProfileSection";
import { MarketingConsentSection } from "@/components/legal/MarketingConsentSection";
import { AccountSection, type DeletedOrganization } from "@/components/settings/AccountSection";
import { SessionLegalLinks } from "@/components/legal/LegalParts";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { useMemoryBadge } from "@/hooks/useMemoryBadge";
import { CountBadge } from "@/components/ds";
import { RegionalSettingsSection } from "@/components/settings/RegionalSettingsSection";
import { MemorySection } from "@/components/settings/memory/MemorySection";
import { AiConnectionsSection } from "@/components/settings/memory/AiConnectionsSection";

const SETTINGS_BLOCKS = ["profile", "organization", "members", "danger-zone", "integrations", "news", "your-account", "memory", "ai-connections"] as const;
const PATH_BLOCKS: Record<string, string> = { memoria: "memory", "conexiones-ia": "ai-connections" };
const ORGANIZATION_BLOCKS = ["organization", "members", "danger-zone", "memory", "ai-connections"];

/** Bloque pedido: la ruta propia (`/settings/memoria`) manda; `?block=` sigue valiendo como alias. */
function blockFromPath(pathname: string): string | null {
  // Las rutas (paths) conservan su nombre actual; el id del bloque ya es el nuevo en inglés.
  const match = /^\/settings\/(memoria|conexiones-ia)\/?$/.exec(pathname);
  return match ? PATH_BLOCKS[match[1]] : null;
}

export default function Settings() {
  const { role, company_id, fund_id, is_owner, legal } = useAuth();
  const hasOrganization = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  const { count: pendingCount, label: pendingLabel } = useMemoryBadge();
  // Integraciones la ven founder e investor (tarjeta de Claude). Las planillas son solo del dueño de una startup.
  const showSheets = SHEETS_VISIBLE && role === "user" && !!company_id && !!is_owner;
  // Claude: el fondo siempre; la startup lo usa con Premium vigente (el plan lo decide el servidor, get-plan).
  const { data: planData, loading: planLoading } = usePlanUsage();
  const premium = planData?.plan?.tier === "premium" && (planData.plan.state === "active" || planData.plan.state === "expiring");
  // Sin Premium la startup la ve bloqueada, para saber que existe. Sin un plan verificado no se afirma nada y no se muestra.
  const knownPlan = !!planData?.plan && planData.plan.state !== "check_failed";
  const claude = !hasOrganization ? "hidden" : role === "investor" || premium ? "open" : knownPlan ? "locked" : "hidden";
  const [params] = useSearchParams();
  // Bloque pedido: la ruta propia (/settings/memoria) manda; ?block= sigue valiendo como alias.
  const { key, pathname } = useLocation();
  const fromPath = blockFromPath(pathname);
  const bloque = fromPath ?? params.get("block");
  // Con el plan aún en camino no se manda a "Mi cuenta" a quien entró por el enlace de Integraciones.
  const waitingPlan = role === "user" && !!planLoading && bloque === "integrations";
  const showIntegrations = showSheets || claude !== "hidden" || waitingPlan;
  // La pestaña sale del bloque pedido en la URL (?block=), al entrar y en cada navegación a la propia pantalla.
  // Tras eliminar la organización el aviso queda aquí arriba. La pestaña de la organización solo existe mientras la sesión la trae:
  // si ya no la trae no se muestra una pestaña vacía y se vuelve a "Mi cuenta".
  const [deleted, setDeleted] = useState<DeletedOrganization | null>(null);
  // Aunque la sesión todavía la traiga, una organización recién eliminada no ofrece código ni invitaciones.
  const showOrgTab = hasOrganization && !deleted;
  const tabFor = (b: string | null) => {
    if (showOrgTab && b && ORGANIZATION_BLOCKS.includes(b)) return "organization";
    if (b === "integrations") return "integrations";
    return b ? "account" : null;
  };
  const [view, setView] = useState(() => ({ key, tab: tabFor(bloque) ?? "account" }));
  // Ajuste durante el render: el bloque de destino ya está montado cuando useSectionAnchor lo busca.
  if (view.key !== key) setView({ key, tab: tabFor(bloque) ?? view.tab });
  // Si la pestaña pedida no existe para esta cuenta (o el plan aún no llegó) se muestra "Mi cuenta".
  const tab = (view.tab === "organization" && !showOrgTab) || (view.tab === "integrations" && !showIntegrations) ? "account" : view.tab;
  const setTab = (next: string) => setView({ key, tab: next });
  // El foco espera a que Memoria avise que terminó de cargar y está visible.
  const [memoryReady, setMemoryReady] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  useSectionAnchor(SETTINGS_BLOCKS, (bloque !== "memory" || memoryReady) && (bloque !== "ai-connections" || aiReady), undefined, fromPath);

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          size="compact"
          title="Configuración"
          subtitle={
            <>
              Tu cuenta personal y {role === "investor" ? "tu organización" : "tu startup"}. Para gestionar{" "}
              {role === "investor" ? "las startups conectadas" : "los fondos conectados"}, ve a{" "}
              <Link to="/conexiones" className="underline underline-offset-2 hover:text-text">
                Conexiones
              </Link>
              .
            </>
          }
          className="mb-0"
        />

        {deleted && (
          <p role="status" className="rounded-card border border-border bg-surface-sidebar px-4 py-3 text-base text-text">
            {deleted.kind === "startup" ? "La startup quedó desactivada." : "El fondo quedó desactivado."}{" "}
            {deleted.date ? `Sus datos se borran de forma definitiva el ${deleted.date}.` : "Sus datos se borran de forma definitiva a los 30 días."}
          </p>
        )}

        {/* Dos pestañas: lo que es de la persona y lo que es de la organización. */}
        <Tabs value={tab} onValueChange={setTab}>
          {showOrgTab && (
            <TabsList>
              <TabsTrigger value="account">Mi cuenta</TabsTrigger>
              <TabsTrigger value="organization" className="gap-2">
                {role === "investor" ? "Mi organización" : "Mi startup"}
                <CountBadge count={pendingCount} label={pendingLabel} />
              </TabsTrigger>
              {showIntegrations && <TabsTrigger value="integrations">Integraciones</TabsTrigger>}
            </TabsList>
          )}

          <TabsContent value="account" className="mt-6">
            <div className="grid items-start gap-8 lg:grid-cols-2">
              <div className="space-y-8">
                <AnchorBlock id="profile" label="Perfil">
                  {(copyLink) => <ProfileSection headerAction={copyLink} />}
                </AnchorBlock>
              </div>
              <div className="space-y-8">
                {legal?.marketing_label && (
                  <AnchorBlock id="news" label="Novedades por correo">
                    {(copyLink) => <MarketingConsentSection headerAction={copyLink} />}
                  </AnchorBlock>
                )}
                {/* Al final y separada: es la única acción destructiva de la pestaña. */}
                <AnchorBlock id="your-account" label="Tu cuenta" className="empty:hidden">
                  {(copyLink) => <AccountSection kind="account" headerAction={copyLink} />}
                </AnchorBlock>
              </div>
            </div>
          </TabsContent>

          {showOrgTab && hasOrganization && (
            <TabsContent value="organization" className="mt-6 space-y-8">
              <div className="grid items-start gap-8 lg:grid-cols-2">
                <AnchorBlock id="organization" label={role === "investor" ? "Datos de la organización" : "Datos de la startup"} className="space-y-8">
                  <MyOrganization />
                  {role === "user" && <RegionalSettingsSection />}
                </AnchorBlock>
                <AnchorBlock id="members" label="Miembros y permisos">
                  <OrganizationSection />
                </AnchorBlock>
              </div>
              {/* Memoria solo aparece donde sirve: el propio bloque decide si se ve (ver flujo Memoria, sección 3.1). */}
              <MemorySection requested={bloque === "memory"} onReadyChange={setMemoryReady} />
              {/* Conexiones de IA, debajo de Memoria: se ve si hay conexiones o si se puede conectar (flujo Memoria, sección 3.8). */}
              <AiConnectionsSection requested={bloque === "ai-connections"} onReadyChange={setAiReady} />
              {is_owner && !deleted && (
                <AnchorBlock id="danger-zone" label="Zona de peligro" className="empty:hidden">
                  {(copyLink) => <AccountSection kind="organization" headerAction={copyLink} onOrganizationDeleted={setDeleted} />}
                </AnchorBlock>
              )}
            </TabsContent>
          )}

          {/* Pestaña propia: hoy solo está Google Sheets y se sumarán más. Los fondos conectados se gestionan en /conexiones. */}
          {showIntegrations && (
            <TabsContent value="integrations" className="mt-6">
              <AnchorBlock id="integrations" label="Integraciones">
                {(copyLink) => <IntegrationsSection headerAction={copyLink} showSheets={showSheets} claude={claude} isOwner={!!is_owner} />}
              </AnchorBlock>
            </TabsContent>
          )}
        </Tabs>

        <SessionLegalLinks className="justify-start" />
      </div>
    </AppLayout>
  );
}
