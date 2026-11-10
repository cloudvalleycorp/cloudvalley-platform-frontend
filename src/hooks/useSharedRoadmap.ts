import { useQuery } from "@tanstack/react-query";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { LIST_SHARED_ROADMAP_URL, type ListRoadmapResponse, type RoadmapPillar, type RoadmapTask } from "@/lib/roadmap";

type Result = { pillars: RoadmapPillar[]; tasks: RoadmapTask[]; readinessScore: number; readinessApplicable: boolean; forbidden: boolean };

async function fetchSharedRoadmap(companyId: string): Promise<Result> {
  const res = await fetch(`${LIST_SHARED_ROADMAP_URL}?company_id=${encodeURIComponent(companyId)}`, {
    credentials: "include",
  });
  if (res.status === 403) return { pillars: [], tasks: [], readinessScore: 0, readinessApplicable: true, forbidden: true };
  // Cualquier otro fallo se expone (isError) para mostrar el aviso con Reintentar: un error del servidor
  // no es lo mismo que "la startup no tiene tareas".
  assertOk(res);
  const data = (await res.json()) as Partial<ListRoadmapResponse>;
  return {
    pillars: Array.isArray(data?.pillars) ? data.pillars : [],
    tasks: Array.isArray(data?.tasks) ? data.tasks : [],
    readinessScore: typeof data?.readiness_score === "number" ? data.readiness_score : 0,
    readinessApplicable: data?.readiness_applicable !== false,
    forbidden: false,
  };
}

/**
 * Lado inversor: tareas de una empresa conectada, validadas en el servidor: mismo criterio que
 * useSharedDocuments.ts/useSharedFinancialReports.ts. Readiness solo se muestra si `readinessApplicable` no es false (D12).
 */
export function useSharedRoadmap(companyId: string | null) {
  const { data, isLoading: loading, error, refetch } = useQuery({
    queryKey: ["shared-roadmap", companyId],
    queryFn: () => fetchSharedRoadmap(companyId!),
    enabled: !!companyId,
    retry: retryUnlessClientError,
  });
  return {
    tasks: data?.tasks ?? [],
    readinessScore: data?.readinessScore ?? 0,
    /** Solo false oculta Readiness (empresa sin tareas del catálogo admin). */
    readinessApplicable: data?.readinessApplicable ?? true,
    loading,
    forbidden: data?.forbidden ?? false,
    isError: !!error,
    errorStatus: errorStatus(error),
    retry: () => refetch(),
  };
}
