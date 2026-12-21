import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchDashboardKpiIds, saveDashboardKpiIds } from "@/lib/dashboardKpis";

// KPIs del Dashboard por startup. El backend guarda la selección; si nunca se
// configuró (null), se usa el default que calcula el caller a partir del
// catálogo de métricas. Si la lectura falla NO se usa el default: se devuelve
// una lista vacía y `error` en true, para no mostrar una sugerencia como si
// fuera lo guardado ni dejar que el selector la pise al guardar.
const EMPTY_IDS: string[] = [];

export function useDashboardKpis(companyId: string | null, defaultIds: string[]) {
  const queryClient = useQueryClient();
  const queryKey = ["dashboard-kpis", companyId] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => fetchDashboardKpiIds(companyId!),
    enabled: !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const savedIds = query.data ?? null;
  const kpiIds = query.isError || query.isLoading ? EMPTY_IDS : savedIds ?? defaultIds;

  const mutation = useMutation({
    mutationFn: (ids: string[]) => saveDashboardKpiIds(companyId!, ids),
    onSuccess: (ids) => {
      queryClient.setQueryData(queryKey, ids);
    },
  });

  return {
    kpiIds,
    loading: query.isLoading,
    error: query.isError,
    // true si el servidor devolvió una lista (aunque vacía); false si nunca se configuró (null) y se muestra la sugerida.
    isSaved: savedIds !== null,
    retry: () => void query.refetch(),
    saving: mutation.isPending,
    saveKpis: mutation.mutateAsync,
  };
}
