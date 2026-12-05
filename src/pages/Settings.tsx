import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IntegrationsSection } from "@/components/IntegrationsSection";
import { MyOrganization } from "@/components/MyOrganization";
import { OrganizationSection } from "@/components/OrganizationSection";
import { ProfileSection } from "@/components/ProfileSection";
import { MarketingConsentSection } from "@/components/legal/MarketingConsentSection";
import { AccountSection } from "@/components/settings/AccountSection";
import { SessionLegalLinks } from "@/components/legal/LegalParts";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { RegionalSettingsSection } from "@/components/settings/RegionalSettingsSection";

const SETTINGS_BLOCKS = ["perfil", "organizacion", "miembros", "integraciones", "novedades", "tu-cuenta"] as const;

export default function Settings() {
  const { role, company_id, fund_id, is_owner, legal } = useAuth();
  const hasOrganization = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  // Integraciones es del lado startup y solo la gestiona el dueño.
  const showIntegrations = role === "user" && !!company_id && !!is_owner;
  // La pestaña inicial sale del bloque pedido en la URL (?bloque=), para que los enlaces directos sigan funcionando.
  const [params] = useSearchParams();
  const bloque = params.get("bloque");
  const [tab, setTab] = useState(hasOrganization && (bloque === "organizacion" || bloque === "miembros") ? "organizacion" : showIntegrations && bloque === "integraciones" ? "integraciones" : "cuenta");
  useSectionAnchor(SETTINGS_BLOCKS);

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          size="compact"
          title="Configuración"
          subtitle={
            // El admin y la persona sin organización solo tienen su cuenta personal: ni startup ni Conexiones.
            hasOrganization ? (
              <>
                Tu cuenta personal y {role === "investor" ? "tu organización" : "tu startup"}. Para gestionar{" "}
                {role === "investor" ? "las startups conectadas" : "los fondos conectados"}, ve a{" "}
                <Link to="/conexiones" className="underline underline-offset-2 hover:text-text">
                  Conexiones
                </Link>
                .
              </>
            ) : (
              "Tu cuenta personal."
            )
          }
          className="mb-0"
        />

        {/* Dos pestañas: lo que es de la persona y lo que es de la organización. */}
        <Tabs value={tab} onValueChange={setTab}>
          {hasOrganization && (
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
                {/* Al final y separada: son las únicas acciones destructivas de la pantalla. */}
                <AnchorBlock id="tu-cuenta" label="Tu cuenta" className="empty:hidden">
                  {(copyLink) => <AccountSection headerAction={copyLink} />}
                </AnchorBlock>
              </div>
            </div>
          </TabsContent>

          {hasOrganization && (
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
            </TabsContent>
          )}

          {/* Pestaña propia: hoy solo está Google Sheets y se sumarán más. Los fondos conectados se gestionan en /conexiones. */}
          {showIntegrations && (
            <TabsContent value="integraciones" className="mt-6">
              <AnchorBlock id="integraciones" label="Integraciones">
                {(copyLink) => <IntegrationsSection headerAction={copyLink} />}
              </AnchorBlock>
            </TabsContent>
          )}
        </Tabs>

        <SessionLegalLinks className="justify-start" />
      </div>
    </AppLayout>
  );
}
