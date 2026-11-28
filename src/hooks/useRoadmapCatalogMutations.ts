import { toast } from "sonner";
import { describeUpsertResult, handleTaskWriteError, TASK_ALREADY_CREATED_MESSAGE, TASK_IN_PROGRESS_MESSAGE, type UpsertTaskResult } from "@/lib/tasks";
import { handleMembershipError } from "@/lib/membership";
import {
  UPSERT_ROADMAP_PILLAR_URL,
  DELETE_ROADMAP_PILLAR_URL,
  UPSERT_ROADMAP_TASK_URL,
  DELETE_ROADMAP_TASK_URL,
  type UpsertRoadmapPillarRequest,
  type UpsertRoadmapTaskRequest,
} from "@/lib/roadmap";

/**
 * Escritura del catálogo de Roadmap — compartido entre admin (catálogo
 * global), founder (tareas propias de su startup) e inversor (requisitos
 * para su portfolio). scope/company_id/fund_id nunca se mandan, el backend
 * los infiere de la sesión — acá solo se arma el body con lo que cada
 * caller sabe (pillar_id/task_id presente = update, ausente = create).
 */
export function useRoadmapCatalogMutations() {
  const upsertPillar = async (body: UpsertRoadmapPillarRequest): Promise<boolean> => {
    try {
      const res = await fetch(UPSERT_ROADMAP_PILLAR_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (await handleMembershipError(res)) return false;
      toast.success(body.pillar_id ? "Pilar actualizado" : "Pilar creado");
      return true;
    } catch {
      toast.error("No se pudo guardar el pilar");
      return false;
    }
  };

  const deletePillar = async (pillarId: string): Promise<boolean> => {
    try {
      const res = await fetch(DELETE_ROADMAP_PILLAR_URL, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pillar_id: pillarId }),
      });
      if (await handleMembershipError(res)) return false;
      toast.success("Pilar eliminado");
      return true;
    } catch {
      toast.error("No se pudo eliminar el pilar");
      return false;
    }
  };

  // `targets`: startups ya cargadas por el caller, solo para nombrar a quién no se pudo avisar por correo.
  const upsertTask = async (body: UpsertRoadmapTaskRequest, opts: { targets?: { id: string; name: string }[] } = {}): Promise<boolean> => {
    try {
      const res = await fetch(UPSERT_ROADMAP_TASK_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      // 409 al crear con client_request_id: el mismo pedido todavía se está procesando. No es éxito ni se duplica.
      if (res.status === 409 && body.client_request_id) {
        const conflict = await res.clone().json().catch(() => null);
        const code = (conflict as { code?: string; error?: string } | null)?.code ?? (conflict as { error?: string } | null)?.error;
        if (code !== "not_done") {
          toast.error(TASK_IN_PROGRESS_MESSAGE);
          return false;
        }
      }
      if (await handleTaskWriteError(res)) return false;
      let result: UpsertTaskResult | null = null;
      try {
        result = await res.json();
      } catch {
        result = null; // la tarea se guardó igual; solo faltan los datos del aviso
      }
      // duplicate: el servidor ya tenía esta tarea (reintento de un pedido que sí se había guardado). No se avisa de nuevo.
      if (result?.duplicate === true) {
        toast.success(TASK_ALREADY_CREATED_MESSAGE);
        return true;
      }
      const { success, warning } = describeUpsertResult(!!body.task_id, result, opts.targets);
      toast.success(success);
      if (warning) toast.warning(warning);
      return true;
    } catch {
      toast.error("No pudimos guardar la tarea. Revisa tu conexión y prueba de nuevo.");
      return false;
    }
  };

  const deleteTask = async (taskId: string): Promise<boolean> => {
    try {
      const res = await fetch(DELETE_ROADMAP_TASK_URL, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task_id: taskId }),
      });
      if (await handleMembershipError(res)) return false;
      toast.success("Tarea eliminada");
      return true;
    } catch {
      toast.error("No se pudo eliminar la tarea");
      return false;
    }
  };

  return { upsertPillar, deletePillar, upsertTask, deleteTask };
}
