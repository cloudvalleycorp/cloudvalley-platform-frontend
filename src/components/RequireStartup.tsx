import type { ReactNode } from "react";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen } from "@/components/NoMembershipScreen";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Guardián único de las secciones de la startup. Una cuenta de startup sin organización ve siempre la misma pantalla
 * ("Aún no tienes una startup") en lugar de una sección vacía con acciones que no hacen nada.
 * Va por encima de la página: sin startup ni siquiera se monta, así que sus hooks nunca corren con `company_id` nulo.
 * Sin sesión o con otro rol no decide: la propia página redirige a ingresar o muestra "no es tu área".
 */
export function RequireStartup({ children }: { children: ReactNode }) {
  const { loading, user, role, company_id, email } = useAuth();
  if (loading || !user || role !== "user" || company_id) return <>{children}</>;
  return (
    <AppLayout>
      <NoMembershipScreen role="user" email={email} />
    </AppLayout>
  );
}
