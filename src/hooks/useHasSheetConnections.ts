import { useQuery } from "@tanstack/react-query";
import { LIST_SHEET_CONNECTIONS_URL } from "@/lib/sheetsIntegration";

/**
 * ¿La empresa tiene al menos una conexión de planilla? Decide si se ven "Fuentes de datos" y "Salud de datos" en Métricas
 * (una startup que carga a mano no los necesita). Si la consulta falla se trata como "no tiene": se oculta, nunca se inventa.
 */
export function useHasSheetConnections(companyId: string | null, enabled = true) {
  const query = useQuery({
    queryKey: ["sheet-connections-count", companyId],
    enabled: !!companyId && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`${LIST_SHEET_CONNECTIONS_URL}?company_id=${encodeURIComponent(companyId as string)}`, { credentials: "include" });
      if (!res.ok) return 0;
      const data = await res.json();
      return Array.isArray(data?.connections) ? data.connections.length : 0;
    },
  });
  return { hasSheets: (query.data ?? 0) > 0, loaded: !query.isLoading };
}
