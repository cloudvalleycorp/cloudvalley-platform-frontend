import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IntegrationsSection } from "@/components/IntegrationsSection";
import { MyOrganization } from "@/components/MyOrganization";
import { OrganizationSection } from "@/components/OrganizationSection";
import { ProfileSection } from "@/components/ProfileSection";
import { MarketingConsentSection } from "@/components/legal/MarketingConsentSection";
import { AccountSection, type DeletedOrganization } from "@/components/settings/AccountSection";
import { SessionLegalLinks } from "@/components/legal/LegalParts";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { RegionalSettingsSection } from "@/components/settings/RegionalSettingsSection";

const SETTINGS_BLOCKS = ["perfil", "organizacion", "miembros", "zona-peligro", "integraciones", "novedades", "tu-cuenta"] as const;
const ORGANIZATION_BLOCKS = ["organizacion", "miembros", "zona-peligro"];

export default function Settings() {
  const { role, company_id, fund_id, is_owner, legal } = useAuth();
  const hasOrganization = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  // Integraciones la ven founder e investor (tarjeta de Claude). Las planillas son solo del dueño de una startup.
  const showIntegrations = hasOrganization;
  const showSheets = role === "user" && !!company_id && !!is_owner;
  // La pestaña sale del bloque pedido en la URL (?bloque=), al entrar y en cada navegación a la propia pantalla.
  const [params] = useSearchParams();
  const bloque = params.get("bloque");
  const { key } = useLocation();
  // Tras eliminar la organización el aviso queda aquí arriba. La pestaña de la organización solo existe mientras la sesión la trae:
  // si ya no la trae no se muestra una pestaña vacía y se vuelve a "Mi cuenta".
  const [deleted, setDeleted] = useState<DeletedOrganization | null>(null);
  // Aunque la sesión todavía la traiga, una organización recién eliminada no ofrece código ni invitaciones.
  const showOrgTab = hasOrganization && !deleted;
  const tabFor = (b: string | null) => {
    if (showOrgTab && b && ORGANIZATION_BLOCKS.includes(b)) return "organizacion";
    if (showIntegrations && b === "integraciones") return "integraciones";
    return b ? "cuenta" : null;
  };
  const [view, setView] = useState(() => ({ key, tab: tabFor(bloque) ?? "cuenta" }));
  // Ajuste durante el render: el bloque de destino ya está montado cuando useSectionAnchor lo busca.
  if (view.key !== key) setView({ key, tab: tabFor(bloque) ?? view.tab });
  const tab = view.tab === "organizacion" && !showOrgTab ? "cuenta" : view.tab;
  const setTab = (next: string) => setView({ key, tab: next });
  useSectionAnchor(SETTINGS_BLOCKS);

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
              <TabsTrigger value="cuenta">Mi cuenta</TabsTrigger>
              <TabsTrigger value="organizacion">{role === "investor" ? "Mi organización" : "Mi startup"}</TabsTrigger>
              {showIntegrations && <TabsTrigger value="integraciones">Integraciones</TabsTrigger>}
            </TabsList>
          )}

          <TabsContent value="cuenta" className="mt-6">
            <div className="grid items-start gap-8 lg:grid-cols-2">
              <div className="space-y-8">
                <AnchorBlock id="perfil" label="Perfil">
                  {(copyLink) => <ProfileSection headerAction={copyLink} />}
                </AnchorBlock>
              </div>
              <div className="space-y-8">
                {legal?.marketing_label && (
                  <AnchorBlock id="novedades" label="Novedades por correo">
                    {(copyLink) => <MarketingConsentSection headerAction={copyLink} />}
                  </AnchorBlock>
                )}
                {/* Al final y separada: es la única acción destructiva de la pestaña. */}
                <AnchorBlock id="tu-cuenta" label="Tu cuenta" className="empty:hidden">
                  {(copyLink) => <AccountSection kind="account" headerAction={copyLink} />}
                </AnchorBlock>
              </div>
            </div>
          </TabsContent>

          {showOrgTab && hasOrganization && (
            <TabsContent value="organizacion" className="mt-6 space-y-8">
              <div className="grid items-start gap-8 lg:grid-cols-2">
                <AnchorBlock id="organizacion" label={role === "investor" ? "Datos de la organización" : "Datos de la startup"} className="space-y-8">
                  <MyOrganization />
                  {role === "user" && <RegionalSettingsSection />}
                </AnchorBlock>
                <AnchorBlock id="miembros" label="Miembros y permisos">
                  <OrganizationSection />
                </AnchorBlock>
              </div>
              {is_owner && !deleted && (
                <AnchorBlock id="zona-peligro" label="Zona de peligro" className="empty:hidden">
                  {(copyLink) => <AccountSection kind="organization" headerAction={copyLink} onOrganizationDeleted={setDeleted} />}
                </AnchorBlock>
              )}
            </TabsContent>
          )}

          {/* Pestaña propia: hoy solo está Google Sheets y se sumarán más. Los fondos conectados se gestionan en /conexiones. */}
          {showIntegrations && (
            <TabsContent value="integraciones" className="mt-6">
              <AnchorBlock id="integraciones" label="Integraciones">
                {(copyLink) => <IntegrationsSection headerAction={copyLink} showSheets={showSheets} />}
              </AnchorBlock>
            </TabsContent>
          )}
        </Tabs>

        <SessionLegalLinks className="justify-start" />
      </div>
    </AppLayout>
  );
}
