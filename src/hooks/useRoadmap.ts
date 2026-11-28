import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleTaskWriteError } from "@/lib/tasks";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { LIST_ROADMAP_URL, TOGGLE_TASK_STATUS_URL, type ListRoadmapResponse, type RoadmapTaskStatus } from "@/lib/roadmap";

async function fetchRoadmap(companyId: string): Promise<ListRoadmapResponse> {
  const res = await fetch(`${LIST_ROADMAP_URL}?company_id=${encodeURIComponent(companyId)}`, {
    credentials: "include",
  });
  // Bug real encontrado en auditoría (2026-09-29): un !res.ok (500, CORS)
  // devolvía silenciosamente {pillars:[], tasks:[]} — idéntico a un roadmap
  // genuinamente vacío. Tirar acá deja que react-query exponga isError, para
  // que la pantalla pueda distinguir "no tenés tareas" de "falló la carga".
  assertOk(res);
  const data = await res.json();
  return {
    readiness_score: data?.readiness_score ?? 0,
    readiness_applicable: data?.readiness_applicable,
    pillars: Array.isArray(data?.pillars) ? data.pillars : [],
    tasks: Array.isArray(data?.tasks) ? data.tasks : [],
  };
}

/** Data layer de Roadmap (founder) — habla con el gateway de Cloud Functions, nunca Supabase. */
export function useRoadmap(companyId: string | null) {
  const queryClient = useQueryClient();
  const queryKey = ["roadmap", companyId] as const;

  const { data, isLoading: loading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchRoadmap(companyId!),
    enabled: !!companyId,
    retry: retryUnlessClientError,
  });

  const reload = () => queryClient.invalidateQueries({ queryKey });

  const toggleStatus = async (startupTaskId: string, next: RoadmapTaskStatus): Promise<boolean> => {
    if (!companyId) return false;
    try {
      const res = await fetch(TOGGLE_TASK_STATUS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, startup_task_id: startupTaskId, status: next }),
      });
      if (await handleTaskWriteError(res)) return false;
      reload();
      return true;
    } catch {
      toast.error("No pudimos actualizar la tarea. Revisa tu conexión y prueba de nuevo.");
      return false;
    }
  };

  return {
    pillars: data?.pillars ?? [],
    tasks: data?.tasks ?? [],
    readinessScore: data?.readiness_score ?? 0,
    /** Solo false oculta Readiness (empresa sin tareas del catálogo admin). */
    readinessApplicable: data?.readiness_applicable !== false,
    loading,
    error: !!error,
    /** Estado HTTP del fallo de carga (null si fue de red). */
    errorStatus: errorStatus(error),
    retry: refetch,
    toggleStatus,
    reload,
  };
}
