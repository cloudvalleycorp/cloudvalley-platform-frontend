import { useAuth } from "@/contexts/AuthContext";
import { useMemoryCount } from "@/hooks/useMemoria";
import { memoriaText } from "@/lib/memoriaText";

/**
 * Pendientes de memoria para la insignia del menú (flujo Memoria, sección 3.7). Lee la misma consulta que el bloque
 * Memoria: no hay un segundo origen del conteo. Sin organización o con otro rol no se hace el pedido. Un fallo, un
 * 401, un 403 o un 404 no muestran nada: simplemente no hay insignia. `puede_confirmar` lo decide el servidor.
 */
export function useMemoryBadge(): { count: number; label: string } {
  const { role, company_id, fund_id } = useAuth();
  const applicable = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  const query = useMemoryCount(applicable, { refreshOnFocus: true });
  const data = query.isError ? undefined : query.data;
  const n = data?.puede_confirmar === true && typeof data.por_confirmar === "number" ? data.por_confirmar : 0;
  const count = Number.isInteger(n) && n > 0 ? n : 0;
  return { count, label: memoriaText.pending_badge_aria(count) };
}
