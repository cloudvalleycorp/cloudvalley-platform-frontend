import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { Link } from "react-router-dom";
import { IntegrationsSection } from "@/components/IntegrationsSection";
import { MyOrganization } from "@/components/MyOrganization";
import { OrganizationSection } from "@/components/OrganizationSection";
import { ProfileSection } from "@/components/ProfileSection";
import { MarketingConsentSection } from "@/components/legal/MarketingConsentSection";
import { DataRequestList } from "@/components/legal/DataRequests";
import { SectionCard } from "@/components/SectionCard";
import { SessionLegalLinks } from "@/components/legal/LegalParts";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { RegionalSettingsSection } from "@/components/settings/RegionalSettingsSection";

const SETTINGS_BLOCKS = ["perfil", "organizacion", "integraciones", "novedades", "tus-datos"] as const;

export default function Settings() {
  const { role, company_id, fund_id, is_owner, legal } = useAuth();
  useSectionAnchor(SETTINGS_BLOCKS);

  return (
    <AppLayout>
      {/* Ancho intencionalmente menor al resto (max-w-6xl): es un formulario
          de un solo registro, no una tabla o lista — más ancho no aporta. */}
      <div className="max-w-2xl mx-auto px-8 py-12 space-y-8">
        <PageHeader
          size="compact"
          title="Configuración"
          subtitle={
            <>
              Tu perfil, tu {role === "investor" ? "organización" : "startup"}, quién forma parte
              {role === "user" ? " y tus integraciones" : ""}. Para gestionar{" "}
              {role === "investor" ? "las startups conectadas" : "los fondos conectados"}, ve a{" "}
              <Link to="/conexiones" className="underline underline-offset-2 hover:text-foreground">
                Conexiones
              </Link>
              .
            </>
          }
          className="mb-0"
        />

        {/* Perfil (antes era la pantalla /account aparte — mockup aprobado
            la fusiona aquí, un solo shell de Configuración) */}
        <AnchorBlock id="perfil" label="Perfil">
          {(copyLink) => <ProfileSection headerAction={copyLink} />}
        </AnchorBlock>

        {/* Mi organización + Miembros */}
        {((role === "user" && !!company_id) || (role === "investor" && !!fund_id)) && (
          <AnchorBlock id="organizacion" label="Mi organización y miembros" className="space-y-8">
            <MyOrganization />
            {role === "user" && <RegionalSettingsSection />}
            <OrganizationSection />
          </AnchorBlock>
        )}

        {/* Privacidad e Integraciones son conceptos del lado startup (qué
            métricas/docs comparte, qué herramientas sincroniza) — no aplican
            a un fondo/inversor. Qué organizaciones están conectadas a la
            startup se gestiona en /conexiones, no aquí. */}
        {role === "user" && is_owner && (
          <AnchorBlock id="integraciones" label="Integraciones">
            {(copyLink) => <IntegrationsSection headerAction={copyLink} />}
          </AnchorBlock>
        )}
        {legal?.marketing_label && (
          <AnchorBlock id="novedades" label="Novedades por correo">
            {(copyLink) => <MarketingConsentSection headerAction={copyLink} />}
          </AnchorBlock>
        )}

        <AnchorBlock id="tus-datos" label="Tus datos">
          {(copyLink) => (
            <SectionCard title="Tus datos" description="Cada pedido se hace por correo desde la dirección de tu cuenta." action={copyLink}>
              <DataRequestList />
            </SectionCard>
          )}
        </AnchorBlock>

        <SessionLegalLinks className="justify-start" />
      </div>
    </AppLayout>
  );
}
