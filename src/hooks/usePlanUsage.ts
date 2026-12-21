import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useMyPlanQuery, type GetPlanResponse } from "@/lib/plans";

/**
 * Uso de IA y de almacenamiento de la PROPIA cuenta (`get-plan`, misma caché que "Tu plan"). El admin no tiene get-plan:
 * no se pide. `data` es undefined mientras carga o si falló: quien lo usa no muestra nada en lugar de inventar cifras.
 */
export function usePlanUsage(): { data: GetPlanResponse | undefined; role: string | null | undefined; isOwner: boolean; loading: boolean; refetch: () => void; invalidate: () => void } {
  const { role, company_id, fund_id, is_owner } = useAuth();
  const enabled = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  const qc = useQueryClient();
  const query = useMyPlanQuery(enabled);
  return { data: enabled && !query.isError ? query.data : undefined, role, isOwner: !!is_owner, loading: enabled && query.isLoading, refetch: () => void query.refetch(), invalidate: () => void qc.invalidateQueries({ queryKey: ["my-plan"] }) };
}
