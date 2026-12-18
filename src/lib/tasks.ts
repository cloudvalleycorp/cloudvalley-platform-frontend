import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/apiConfig";
import { redirectToLogin } from "@/lib/navigation";
import type { Criticality, RoadmapScope, RoadmapTaskStatus, UpsertRoadmapTaskRequest } from "@/lib/roadmap";

// Módulo único del mapeo de tareas de fondo (D81, D83, D84, D85), alineado con el contrato real del
// backend (task-TASKS-backend-report.md).

// Reapertura por el fondo dueño de la tarea: POST {company_id, startup_task_id}.
// 200 {success, startup_task_id, status:"pending"}; 403; 404; 409 not_done.
export const REOPEN_STARTUP_TASK_URL = `${API_BASE_URL}/reopen-startup-task`;
export function buildReopenBody(companyId: string, startupTaskId: string) {
  return { company_id: companyId, startup_task_id: startupTaskId };
}

/** Campos comunes que usan el orden y los grupos, tanto de list-roadmap como de list-portfolio-tasks. */
export type TaskLike = {
  status: RoadmapTaskStatus;
  is_overdue: boolean;
  due_date: string | null;
  created_at: string | null;
  completed_at?: string | null;
  /** Prioridad. Ausente o null = va última entre las de igual fecha. */
  criticality?: Criticality | null;
};

export function isDone(t: { status: RoadmapTaskStatus }): boolean {
  return t.status === "done";
}

/** Mensaje cuando el fondo no puede abrir el documento o reporte que cumplió la tarea. Vale tanto si nunca se compartió como si se dejó de compartir. */
export const EVIDENCE_NOT_SHARED_MESSAGE = "El documento o reporte que cumplió esta tarea no está compartido con el fondo, por eso no se puede abrir";

// ---- Orden ----

function dueKey(t: TaskLike): number {
  return t.due_date ? new Date(`${t.due_date}T00:00:00`).getTime() : Number.POSITIVE_INFINITY;
}

// Mismo orden que el servidor (list-portfolio-tasks: CRITICALITY_ORDER): Crítica, Recomendada, Opcional; sin dato, al final.
const CRITICALITY_RANK: Record<string, number> = { critical: 0, recommended: 1, optional: 2 };
function criticalityRank(t: TaskLike): number {
  return (t.criticality ? CRITICALITY_RANK[t.criticality] : undefined) ?? 99;
}

/**
 * Orden único de tareas dentro de un grupo (D-orden): vencidas, luego vencimiento ascendente (sin fecha al final),
 * a igual fecha Crítica, Recomendada, Opcional y sin prioridad, y al final creación. Cumplidas al final, la más reciente arriba.
 * No ordena los grupos entre sí (eso lo hace `orderNamedGroups`).
 */
export function compareTasks(a: TaskLike, b: TaskLike): number {
  const aDone = isDone(a);
  const bDone = isDone(b);
  if (aDone !== bDone) return aDone ? 1 : -1;
  if (aDone && bDone) return (b.completed_at ?? "").localeCompare(a.completed_at ?? "");
  if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
  const d = dueKey(a) - dueKey(b);
  if (d !== 0 && !Number.isNaN(d)) return d;
  const c = criticalityRank(a) - criticalityRank(b);
  if (c !== 0) return c;
  return (a.created_at ?? "").localeCompare(b.created_at ?? "");
}

export function sortTasks<T extends TaskLike>(tasks: T[]): T[] {
  return [...tasks].sort(compareTasks);
}

// ---- Grupos ----

export type TaskGroupKind = "fund" | "startup" | "mine" | "catalog";

export type TaskGroup<T> = {
  key: string;
  kind: TaskGroupKind;
  name: string;
  tasks: T[]; // ya ordenadas
  pending: number;
  overdue: number;
  done: number;
};

function makeGroup<T extends TaskLike>(key: string, kind: TaskGroupKind, name: string, tasks: T[]): TaskGroup<T> {
  const pendingTasks = tasks.filter((t) => !isDone(t));
  return {
    key,
    kind,
    name,
    tasks: sortTasks(tasks),
    pending: pendingTasks.length,
    overdue: pendingTasks.filter((t) => t.is_overdue).length,
    done: tasks.length - pendingTasks.length,
  };
}

function orderNamedGroups<T>(groups: TaskGroup<T>[]): TaskGroup<T>[] {
  return [...groups].sort((a, b) => {
    if ((a.overdue > 0) !== (b.overdue > 0)) return a.overdue > 0 ? -1 : 1;
    return a.name.localeCompare(b.name, "es");
  });
}

export type StartupSideTask = TaskLike & {
  scope?: RoadmapScope | null;
  fund_id?: string | null;
  fund_name?: string | null;
};

/** Tarea pedida por un fondo: el servidor manda `scope: "fund"`. */
export function isFundTask(t: { scope?: RoadmapScope | null }): boolean {
  return t.scope === "fund";
}

function startupGroupOf(t: StartupSideTask): "fund" | "mine" | "catalog" {
  if (t.scope === "fund") return "fund";
  if (t.scope === "startup") return "mine";
  return "catalog";
}

export const UNKNOWN_FUND_NAME = "Un fondo";

/**
 * Vista de la startup: un grupo por fondo (vencidas primero, luego alfabético), después "Mis tareas"
 * y al final "De CloudValley". Los grupos vacíos no se devuelven.
 */
export function groupStartupTasks<T extends StartupSideTask>(tasks: T[]): TaskGroup<T>[] {
  const byFund = new Map<string, { name: string; tasks: T[] }>();
  const mine: T[] = [];
  const catalog: T[] = [];
  for (const t of tasks) {
    const g = startupGroupOf(t);
    if (g === "mine") mine.push(t);
    else if (g === "catalog") catalog.push(t);
    else {
      const key = t.fund_id ?? "sin-fondo";
      const entry = byFund.get(key) ?? { name: t.fund_name?.trim() || UNKNOWN_FUND_NAME, tasks: [] };
      entry.tasks.push(t);
      byFund.set(key, entry);
    }
  }
  const fundGroups = orderNamedGroups(
    [...byFund.entries()].map(([key, v]) => makeGroup(`fund:${key}`, "fund", v.name, v.tasks)),
  );
  const out = [...fundGroups];
  if (mine.length > 0) out.push(makeGroup("mine", "mine", "Mis tareas", mine));
  if (catalog.length > 0) out.push(makeGroup("catalog", "catalog", "De CloudValley", catalog));
  return out;
}

/** Vista del fondo: un grupo por startup, mismo orden que en la startup. */
export function groupTasksByStartup<T extends TaskLike & { company_id: string; company_name: string }>(
  tasks: T[],
): TaskGroup<T>[] {
  const byCompany = new Map<string, { name: string; tasks: T[] }>();
  for (const t of tasks) {
    const entry = byCompany.get(t.company_id) ?? { name: t.company_name, tasks: [] };
    entry.tasks.push(t);
    byCompany.set(t.company_id, entry);
  }
  return orderNamedGroups([...byCompany.entries()].map(([key, v]) => makeGroup(`startup:${key}`, "startup", v.name, v.tasks)));
}

// ---- Filtro de estado (fondo) ----

export type TaskFilter = "pending" | "overdue" | "done" | "all";
export const TASK_FILTERS: { key: TaskFilter; label: string }[] = [
  { key: "pending", label: "Pendientes" },
  { key: "overdue", label: "Vencidas" },
  { key: "done", label: "Cumplidas" },
  { key: "all", label: "Todas" },
];

export function matchesFilter(t: TaskLike, f: TaskFilter): boolean {
  switch (f) {
    case "pending":
      return !isDone(t);
    case "overdue":
      return !isDone(t) && t.is_overdue;
    case "done":
      return isDone(t);
    default:
      return true;
  }
}

// ---- Texto ----

/** "3 de octubre de 2026" desde un ISO (fecha o timestamp). Vacío si no se puede leer. */
export function formatLongDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

/** "Reabierta el 3 de octubre de 2026 por Ana". Solo si el servidor manda `reopened_at` y la tarea está pendiente. */
export function reopenedLabel(t: { status: RoadmapTaskStatus; reopened_at?: string | null; reopened_by_name?: string | null }): string | null {
  if (isDone(t) || !t.reopened_at) return null;
  const date = formatLongDate(t.reopened_at);
  const who = t.reopened_by_name?.trim();
  if (!date && !who) return "Reabierta";
  return `Reabierta${date ? ` el ${date}` : ""}${who ? ` por ${who}` : ""}`;
}

/** "Cumplida el 3 de octubre de 2026 por Ana". El nombre solo si el servidor lo manda; nunca se inventa. */
export function completionLabel(t: { status: RoadmapTaskStatus; completed_at?: string | null; completed_by_name?: string | null }): string | null {
  if (!isDone(t)) return null;
  const date = formatLongDate(t.completed_at);
  const who = t.completed_by_name?.trim();
  if (!date && !who) return "Cumplida";
  return `Cumplida${date ? ` el ${date}` : ""}${who ? ` por ${who}` : ""}`;
}

// ---- Alta y edición (sin pilar) ----

export type TaskDraft = {
  title: string;
  description: string;
  due_date: string; // "YYYY-MM-DD", "" = sin fecha (al editar, vaciarla quita el vencimiento)
  criticality: Criticality;
  requires_doc: boolean;
  requires_report: boolean;
};

/** Tarea a editar: lo que el servidor devolvió. `undefined` = el servidor no lo mandó (no se toca). */
export type EditableTask = {
  task_id: string;
  title: string;
  description?: string | null;
  criticality?: Criticality;
  requires_doc?: boolean;
  requires_report?: boolean;
  due_date?: string | null;
};

export function emptyDraft(opts: { requiresDoc?: boolean } = {}): TaskDraft {
  return { title: "", description: "", due_date: "", criticality: "recommended", requires_doc: !!opts.requiresDoc, requires_report: false };
}

export function draftFromTask(t: EditableTask): TaskDraft {
  return {
    title: t.title,
    description: t.description ?? "",
    due_date: t.due_date ?? "",
    criticality: t.criticality ?? "recommended",
    requires_doc: t.requires_doc ?? false,
    requires_report: t.requires_report ?? false,
  };
}

/**
 * Cuerpo de upsert-roadmap-task sin `pillar_id`. En edición manda `task_id` real, el título (siempre presente en
 * el formulario) y SOLO los campos que el usuario cambió: nunca pisa con vacío lo que no tocó (D3). Los destinos
 * no se mandan al editar. Vaciar la fecha de una tarea que la tenía manda `due_date: null` (quita el vencimiento).
 */
export function buildUpsertBody(draft: TaskDraft, opts: { original?: EditableTask | null; targetIds?: string[] }): UpsertRoadmapTaskRequest {
  const { original, targetIds } = opts;
  const title = draft.title.trim();
  if (!original) {
    return {
      title,
      description: draft.description.trim() || undefined,
      criticality: draft.criticality,
      requires_doc: draft.requires_doc,
      requires_report: draft.requires_report,
      order_index: 0,
      target_startup_ids: targetIds,
      due_date: draft.due_date || undefined,
    };
  }
  const base = draftFromTask(original);
  const body: UpsertRoadmapTaskRequest = { task_id: original.task_id, title, order_index: 0 };
  const description = draft.description.trim();
  if (description !== base.description.trim()) body.description = description;
  if (draft.due_date !== base.due_date) body.due_date = draft.due_date || null;
  if (draft.criticality !== base.criticality) body.criticality = draft.criticality;
  if (draft.requires_doc !== base.requires_doc) body.requires_doc = draft.requires_doc;
  if (draft.requires_report !== base.requires_report) body.requires_report = draft.requires_report;
  return body;
}

/** Identificador de una apertura del formulario de alta (1 a 64 caracteres A-Za-z0-9._-). */
export function newClientRequestId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export const TASK_ALREADY_CREATED_MESSAGE = "Esa tarea ya estaba creada. No la duplicamos.";
export const TASK_IN_PROGRESS_MESSAGE = "Esta tarea ya se está guardando. Espera unos segundos y revisa la lista antes de volver a intentar.";

/** Cuántas filas dejó afuera un tope de página (para el aviso "Mostramos las primeras N"). */
export function truncatedBy(total: number, shown: number): number {
  return Math.max(0, total - shown);
}

// ---- Resultado de upsert-roadmap-task ----

export type UpsertTaskResult = {
  task_id?: string;
  duplicate?: boolean;
  notified?: number;
  notify_failed?: boolean | number;
  notify_skipped_company_ids?: string[];
};

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/**
 * Mensajes tras guardar una tarea del fondo. `success` es el éxito; `warning` es un aviso no bloqueante si algún
 * email no salió (tope diario o fallo de envío). Los nombres salen solo de `targets` (startups ya cargadas):
 * un id que no se conoce no se nombra.
 */
export function describeUpsertResult(
  isEdit: boolean,
  result: UpsertTaskResult | null,
  targets: { id: string; name: string }[] = [],
): { success: string; warning: string | null } {
  const base = isEdit ? "Tarea guardada" : "Tarea creada";
  const notified = typeof result?.notified === "number" ? result.notified : 0;
  const success = notified > 0 ? `${base}. Avisamos a ${notified} ${plural(notified, "startup", "startups")} por correo` : base;

  const skippedIds = Array.isArray(result?.notify_skipped_company_ids) ? result.notify_skipped_company_ids : [];
  const failed = !!result?.notify_failed;
  const skippedNames = skippedIds.map((id) => targets.find((c) => c.id === id)?.name ?? null).filter((n): n is string => !!n);
  const unknownSkipped = skippedIds.length - skippedNames.length;
  let who: string | null = null;
  if (skippedIds.length > 0) {
    who = skippedNames.join(", ");
    if (unknownSkipped > 0) who += `${who ? " y " : ""}${unknownSkipped} ${plural(unknownSkipped, "startup más", "startups más")}`;
  } else if (failed) {
    who = notified === 0 && targets.length > 0 ? targets.map((c) => c.name).join(", ") : "alguna de las startups";
  }
  const warning = who ? `No pudimos avisar por correo a ${who}; la tarea igual quedó ${isEdit ? "guardada" : "creada"}` : null;
  return { success, warning };
}

// ---- Errores de escritura ----

const FORBIDDEN_DEFAULT = "No tienes permiso para hacer esto con esta tarea.";
const COMPLETION_FINAL_MESSAGE = "Esta tarea la pidió un fondo y ya está cumplida. Solo el fondo puede reabrirla.";
const NOT_DONE_MESSAGE = "Esta tarea no está cumplida, así que no hay nada que reabrir. Actualizamos la lista.";

/**
 * Avisa el fallo de una escritura sobre tareas con copy propio y devuelve true si hubo fallo (el caller corta).
 * 401 lleva a login; 403 explica quién puede hacerlo; 400 muestra el motivo que manda el servidor.
 * `fund_task_not_cancellable` (D5): la startup no cancela tareas del fondo. `fund_task_completion_final`: 403 al
 * volver a pendiente una tarea del fondo cumplida. 409 `not_done`: se reabrió una tarea que ya no está cumplida.
 */
export async function handleTaskWriteError(res: Response, opts: { forbidden?: string } = {}): Promise<boolean> {
  if (res.ok) return false;
  if (res.status === 401) {
    redirectToLogin();
    return true;
  }
  let body: { error?: string; code?: string } | null = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const code = body?.code ?? body?.error;
  if (res.status === 409 && code === "not_done") {
    toast.error(NOT_DONE_MESSAGE);
    return true;
  }
  if (res.status === 403) {
    if (code === "fund_task_not_cancellable") {
      toast.error("Esta tarea la pidió un fondo. Solo el fondo puede cancelarla. Si no corresponde, háblalo con ellos.");
    } else if (code === "fund_task_completion_final") {
      toast.error(COMPLETION_FINAL_MESSAGE);
    } else {
      toast.error(opts.forbidden ?? FORBIDDEN_DEFAULT);
    }
    return true;
  }
  if (res.status === 400 && body?.error && body.error !== "fund_task_not_cancellable") {
    toast.error(body.error);
    return true;
  }
  toast.error("No pudimos completar la acción. Revisa tu conexión y prueba de nuevo.");
  return true;
}
