import { useNavigate } from "react-router-dom";
import { LoadingCard } from "@/components/LoadingCard";
import { DescriptionBlock } from "@/components/profile/OrganizationProfileView";
import { ProfileErrorState } from "@/components/profile/ProfileErrorState";
import { profileErrorKind, useCounterpartProfile } from "@/lib/counterpartProfile";

/** Descripción de la startup en el Overview de su ficha para el fondo (D98 fase 1). Sin caché; el error va antes que los datos. */
export function StartupDescriptionSection({ companyId }: { companyId: string }) {
  const navigate = useNavigate();
  const query = useCounterpartProfile(companyId);
  return (
    <section aria-labelledby="startup-description-title" aria-busy={query.isLoading}>
      <h2 id="startup-description-title" className="text-sm font-medium text-foreground mb-3">Descripción</h2>
      {query.isLoading ? (
        <LoadingCard lines={3} />
      ) : query.isError ? (
        <ProfileErrorState kind={profileErrorKind(query.error)} onRetry={() => void query.refetch()} backLabel="Volver a Portfolio" onBack={() => navigate("/portfolio")} />
      ) : (
        <DescriptionBlock text={query.data?.profile.description} emptyText="La startup todavía no cargó su descripción." />
      )}
    </section>
  );
}
