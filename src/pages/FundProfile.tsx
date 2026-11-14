import { useNavigate, useParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { LoadingCard } from "@/components/LoadingCard";
import { LoadingState } from "@/components/LoadingState";
import { LoginRedirect } from "@/components/LoginRedirect";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { OrganizationProfileView } from "@/components/profile/OrganizationProfileView";
import { ProfileErrorState } from "@/components/profile/ProfileErrorState";
import { useAuth } from "@/contexts/AuthContext";
import { profileErrorKind, useCounterpartProfile } from "@/lib/counterpartProfile";

// Perfil de un fondo conectado, para la startup (D98 fase 1). Solo `role=user`: el fondo y el admin ven la explicación de acceso.
// La autorización real es del servidor (conexión viva); esta pantalla solo muestra lo que el servidor devuelve.
export default function FundProfile() {
  const { user, loading, role, company_id } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;
  return (
    <AppLayout>
      <FundProfileContent hasCompany={!!company_id} />
    </AppLayout>
  );
}

function FundProfileContent({ hasCompany }: { hasCompany: boolean }) {
  const { fund_id } = useParams<{ fund_id: string }>();
  const navigate = useNavigate();
  const query = useCounterpartProfile(fund_id, hasCompany);
  const goBack = () => navigate("/conexiones");

  let body;
  if (!hasCompany) {
    body = <ProfileErrorState kind="forbidden" onRetry={() => {}} backLabel="Volver a Conexiones" onBack={goBack} />;
  } else if (query.isLoading) {
    body = (
      <div aria-busy="true">
        <LoadingCard lines={5} />
      </div>
    );
  } else if (query.isError) {
    // El error va antes que los datos: si la conexión se cortó, no queda a la vista el perfil de la otra organización.
    body = <ProfileErrorState kind={profileErrorKind(query.error)} onRetry={() => void query.refetch()} backLabel="Volver a Conexiones" onBack={goBack} />;
  } else if (query.data) {
    body = (
      <SectionCard>
        <OrganizationProfileView kind="fund" profile={query.data.profile} />
      </SectionCard>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-12">
      <BackLink to="/conexiones" label="Volver a Conexiones" className="mb-6" />
      <PageHeader title="Perfil del fondo" subtitle="Lo que el fondo cargó sobre sí mismo. Lo ve únicamente quien está conectado con él." />
      {body}
    </div>
  );
}
