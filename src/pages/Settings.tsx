import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IntegrationsSection } from "@/components/IntegrationsSection";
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
const ORGANIZATION_BLOCKS = ["organization", "members", "danger-zone"];
const MEMORY_BLOCKS = ["memory"];
const INTEGRATION_BLOCKS = ["integrations", "ai-connections"];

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
  // Integraciones es la casa de todas las integraciones (hoy, la conexión con una IA) y la ve cualquier persona con organización.
  // Las planillas son solo del dueño de una startup y siguen ocultas por el interruptor.
  const showSheets = SHEETS_VISIBLE && role === "user" && !!company_id && !!is_owner;
  const [params] = useSearchParams();
  // Bloque pedido: la ruta propia (/settings/memoria) manda; ?block= sigue valiendo como alias.
  const { key, pathname } = useLocation();
  const fromPath = blockFromPath(pathname);
  const bloque = fromPath ?? params.get("block");
  // La pestaña sale del bloque pedido en la URL (?block=), al entrar y en cada navegación a la propia pantalla.
  // Tras eliminar la organización el aviso queda aquí arriba. La pestaña de la organización solo existe mientras la sesión la trae:
  // si ya no la trae no se muestra una pestaña vacía y se vuelve a "Mi cuenta".
  const [deleted, setDeleted] = useState<DeletedOrganization | null>(null);
  // Aunque la sesión todavía la traiga, una organización recién eliminada no ofrece código ni invitaciones.
  const showOrgTab = hasOrganization && !deleted;
  const tabFor = (b: string | null) => {
    if (showOrgTab && b && ORGANIZATION_BLOCKS.includes(b)) return "organization";
    if (showOrgTab && b && MEMORY_BLOCKS.includes(b)) return "memory";
    if (showOrgTab && b && INTEGRATION_BLOCKS.includes(b)) return "integrations";
    return b ? "account" : null;
  };
  const [view, setView] = useState(() => ({ key, tab: tabFor(bloque) ?? "account" }));
  // Ajuste durante el render: el bloque de destino ya está montado cuando useSectionAnchor lo busca.
  if (view.key !== key) setView({ key, tab: tabFor(bloque) ?? view.tab });
  // Si la pestaña pedida no existe para esta cuenta (o el plan aún no llegó) se muestra "Mi cuenta".
  // La pestaña Memoria solo existe cuando la sección sería visible (el propio bloque lo avisa); mientras carga, un enlace directo la muestra con su esqueleto.
  const [memoryReady, setMemoryReady] = useState(false);
  const [memorySettled, setMemorySettled] = useState(false);
  // El contador del menú ya sabe si hay pendientes antes de que la sección cargue: así la pestaña no aparece tarde.
  const showMemoryTab = showOrgTab && (memoryReady || (!memorySettled && (pendingCount > 0 || view.tab === "memory")));
  const tab =
    (view.tab === "organization" && !showOrgTab) || (view.tab === "integrations" && !showOrgTab) || (view.tab === "memory" && !showMemoryTab)
      ? "account"
      : view.tab;
  // Si la pestaña pedida no existe, se vuelve a Mi cuenta y se olvida el pedido.
  if (view.tab === "memory" && tab === "account" && showOrgTab) setView({ key, tab: "account" });
  const setTab = (next: string) => setView({ key, tab: next });
  const [aiReady, setAiReady] = useState(false);
  useSectionAnchor(SETTINGS_BLOCKS, (bloque !== "memory" || memoryReady) && (bloque !== "ai-connections" || aiReady), undefined, fromPath);

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          size="compact"
          title="Configuración"
          subtitle={
            role === "admin" ? (
              "Tu cuenta personal."
            ) : (
              <>
                Tu cuenta personal y {role === "investor" ? "tu organización" : "tu startup"}. Para gestionar{" "}
                {role === "investor" ? "las startups conectadas" : "los fondos conectados"}, ve a{" "}
                <Link to="/conexiones" className="underline underline-offset-2 hover:text-text">
                  Conexiones
                </Link>
                .
              </>
            )
          }
          className="mb-0"
        />

        {deleted && (
          <p role="status" className="rounded-card border border-border bg-surface-sidebar px-4 py-3 text-base text-text">
            {deleted.kind === "startup" ? "La startup quedó desactivada." : "El fondo quedó desactivado."}{" "}
            {deleted.date ? `Sus datos se borran de forma definitiva el ${deleted.date}.` : "Sus datos se borran de forma definitiva a los 30 días."}
          </p>
        )}

        {/* Pestañas: lo de la persona, lo de la organización, la conexión con Claude y, solo cuando aplica, Memoria (al final para que Integraciones no se corra al cargar). */}
        <Tabs value={tab} onValueChange={setTab}>
          {showOrgTab && (
            <div className="overflow-x-auto p-1 scroll-px-2">
              <TabsList className="w-max justify-start">
                <TabsTrigger value="account">Mi cuenta</TabsTrigger>
                <TabsTrigger value="organization">{role === "investor" ? "Mi organización" : "Mi startup"}</TabsTrigger>
                <TabsTrigger value="integrations">Integraciones</TabsTrigger>
                {showMemoryTab && (
                  <TabsTrigger value="memory" className="gap-2">
                    Memoria
                    <CountBadge count={pendingCount} label={pendingLabel} />
                  </TabsTrigger>
                )}
              </TabsList>
            </div>
          )}

          <TabsContent value="account" className="mt-6">
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
              <div className="min-w-0 space-y-8">
                <AnchorBlock id="profile" label="Perfil">
                  {(copyLink) => <ProfileSection headerAction={copyLink} />}
                </AnchorBlock>
              </div>
              <div className="min-w-0 space-y-8">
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
              <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
                <AnchorBlock id="organization" label={role === "investor" ? "Datos de la organización" : "Datos de la startup"} className="min-w-0 space-y-8">
                  <MyOrganization />
                </AnchorBlock>
                <AnchorBlock id="members" label="Miembros y permisos" className="min-w-0">
                  <OrganizationSection />
                </AnchorBlock>
              </div>
              {/* Números, huso horario y moneda: a todo el ancho para no dejar un hueco en la columna corta. */}
              {role === "user" && <RegionalSettingsSection />}
              {is_owner && !deleted && (
                <AnchorBlock id="danger-zone" label="Zona de peligro" className="empty:hidden">
                  {(copyLink) => <AccountSection kind="organization" headerAction={copyLink} onOrganizationDeleted={setDeleted} />}
                </AnchorBlock>
              )}
            </TabsContent>
          )}

          {/* Memoria tiene pestaña propia y siempre montada: el propio bloque decide si se ve y avisa, y la pestaña solo existe entonces (flujo Memoria, sección 3.1). */}
          {showOrgTab && (
            <TabsContent value="memory" forceMount hidden={tab !== "memory"} className="mt-6">
              <MemorySection requested={bloque === "memory"} onReadyChange={setMemoryReady} onSettledChange={setMemorySettled} />
            </TabsContent>
          )}

          {/* Pestaña propia: la casa de todas las integraciones. Hoy la conexión con una IA; las planillas siguen ocultas. */}
          {showOrgTab && (
            <TabsContent value="integrations" className="mt-6">
              <AnchorBlock id="integrations" label="Integraciones">
                {(copyLink) => (
                  <div className="space-y-8">
                    {showSheets && <IntegrationsSection headerAction={copyLink} showSheets={showSheets} />}
                    {/* `requested` va fijo: la pestaña Integraciones existe siempre para quien tiene organización, así que la sección siempre se pidió. */}
                    <AiConnectionsSection requested onReadyChange={setAiReady} />
                  </div>
                )}
              </AnchorBlock>
            </TabsContent>
          )}
        </Tabs>

        <SessionLegalLinks className="justify-start" />
      </div>
    </AppLayout>
  );
}
