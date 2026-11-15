import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { Link } from "react-router-dom";
import { IntegrationsSection } from "@/components/IntegrationsSection";
import { MyOrganization } from "@/components/MyOrganization";
import { FundPlanCard } from "@/components/investor/FundPlanCard";
import { OrganizationSection } from "@/components/OrganizationSection";
import { ProfileSection } from "@/components/ProfileSection";
import { RegionalSettingsSection } from "@/components/settings/RegionalSettingsSection";

export default function Settings() {
  const { role, company_id, fund_id, is_owner } = useAuth();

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
              {role === "investor" ? "las startups conectadas" : "los fondos conectados"}, andá a{" "}
              <Link to="/conexiones" className="underline underline-offset-2 hover:text-foreground">
                Conexiones
              </Link>
              .
            </>
          }
          className="mb-0"
        />

        {/* Perfil (antes era la pantalla /account aparte — mockup aprobado
            la fusiona acá, un solo shell de Configuración) */}
        <ProfileSection />

        {/* Mi organización + Miembros */}
        {((role === "user" && !!company_id) || (role === "investor" && !!fund_id)) && (
          <>
            <MyOrganization />
            {role === "user" && <RegionalSettingsSection />}
            {/* El plan del fondo vive en Configuración: no aporta valor en la pantalla de inicio cada vez que se ingresa. */}
            {role === "investor" && <FundPlanCard />}
            <OrganizationSection />
          </>
        )}

        {/* Privacidad e Integraciones son conceptos del lado startup (qué
            métricas/docs comparte, qué herramientas sincroniza) — no aplican
            a un fondo/inversor. Qué organizaciones están conectadas a la
            startup se gestiona en /conexiones, no acá. */}
        {role === "user" && is_owner && (
          <>
            <IntegrationsSection />
          </>
        )}
      </div>
    </AppLayout>
  );
}
