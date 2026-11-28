import { useState } from "react";
import { Link } from "react-router-dom";
import { Info, Upload, RefreshCw, FileBarChart, CheckCircle2, Circle, Pencil, Trash2, ChevronDown, RotateCcw } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CRITICALITY_LABELS, dueLabel, type RoadmapTask, type RoadmapTaskStatus } from "@/lib/roadmap";
import { EVIDENCE_NOT_SHARED_MESSAGE, completionLabel, isDone, isFundTask, reopenedLabel, type TaskGroup } from "@/lib/tasks";

type RowActions = {
  onOpenTask: (task: RoadmapTask) => void;
  // Lado fondo: sin checkbox interactivo (el estado se ve con ícono) ni acciones de subir documento.
  // onToggleStatus/onUpload se ignoran si readOnly es true.
  readOnly?: boolean;
  onToggleStatus?: (task: RoadmapTask, next: RoadmapTaskStatus) => void;
  onUpload?: (task: RoadmapTask, file: File) => void;
  // Editar y cancelar solo se ofrecen si el caller los pasa Y la tarea es administrable (ver canManageTask).
  onEditTask?: (task: RoadmapTask) => void;
  onCancelTask?: (task: RoadmapTask) => void;
  // Reabrir una tarea cumplida: solo lado fondo (D84).
  onReopenTask?: (task: RoadmapTask) => void;
  // Quién puede editar y cancelar. Por defecto, tareas con requested_by_user_id (lado fondo: lo devuelve el
  // servidor). La startup pasa una regla que excluye las tareas del fondo (D5).
  canManageTask?: (task: RoadmapTask) => boolean;
  // Para no mostrar "Pedida por <vos mismo>" en una tarea propia.
  currentUserId?: string | null;
  // Tareas con un cambio de estado en curso: el checkbox queda deshabilitado (sin doble envío).
  busyIds?: ReadonlySet<string>;
};

const defaultCanManage = (t: RoadmapTask) => !!t.requested_by_user_id;

function TaskRow({
  t,
  onOpenTask,
  readOnly = false,
  onToggleStatus,
  onUpload,
  onEditTask,
  onCancelTask,
  onReopenTask,
  canManageTask = defaultCanManage,
  currentUserId = null,
  busyIds,
}: RowActions & { t: RoadmapTask }) {
  const done = isDone(t);
  const due = done ? null : dueLabel(t.due_date, t.is_overdue);
  const requester = t.requested_by_name && t.requested_by_user_id !== currentUserId ? t.requested_by_name : null;
  const completed = completionLabel(t) ?? reopenedLabel(t);
  const locked = isFundTask(t) && done;
  const manage = canManageTask(t);
  return (
    <li className="flex items-start gap-3 px-4 py-3 border-b border-border/50 last:border-0 group">
      {readOnly ? (
        done ? (
          <CheckCircle2 size={16} strokeWidth={1.5} className="text-success-dark shrink-0 mt-0.5" aria-label="Cumplida" />
        ) : (
          <Circle size={16} strokeWidth={1.5} className="text-muted-foreground shrink-0 mt-0.5" aria-label="Pendiente" />
        )
      ) : (
        <Checkbox
          className="mt-0.5"
          checked={done}
          disabled={locked || busyIds?.has(t.startup_task_id)}
          onCheckedChange={() => onToggleStatus?.(t, done ? "pending" : "done")}
          aria-label={
            locked
              ? `"${t.title}" está cumplida. Solo el fondo puede reabrirla`
              : `Marcar "${t.title}" como ${done ? "pendiente" : "cumplida"}`
          }
        />
      )}
      <div className="flex-1 min-w-0">
        <span className={cn("text-sm", done && "text-muted-foreground line-through")}>{t.title}</span>
        {(due || requester || completed) && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {requester && <span>Pedida por {requester}</span>}
            {requester && (due || completed) && <span className="mx-1.5 text-border">·</span>}
            {due && <span className={cn(t.is_overdue && "text-destructive-dark font-medium")}>{due}</span>}
            {completed && <span>{completed}</span>}
          </p>
        )}
        {done && t.evidence_not_shared && <p className="text-xs text-muted-foreground mt-0.5">{EVIDENCE_NOT_SHARED_MESSAGE}.</p>}
      </div>
      <span
        className={cn(
          "text-[0.6875rem] font-medium uppercase tracking-wide px-2 py-[1.5px] rounded-full shrink-0 mt-[3px]",
          t.criticality === "critical" ? "bg-destructive/10 text-destructive-dark" : "bg-secondary text-secondary-foreground",
        )}
      >
        {CRITICALITY_LABELS[t.criticality]}
      </span>
      {t.requires_report && !readOnly && !done && (
        <Link
          to="/reporting"
          title="Se completa creando y compartiendo un reporte"
          aria-label="Se completa creando y compartiendo un reporte"
          className="text-muted-foreground hover:text-foreground transition-all mt-0.5"
        >
          <FileBarChart size={14} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      )}
      {t.requires_doc && !readOnly && !done && (
        <label
          className="cursor-pointer text-muted-foreground hover:text-foreground transition-all mt-0.5"
          title={t.document_id ? "Reemplazar documento" : "Subir documento"}
        >
          {t.document_id ? <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" /> : <Upload size={14} strokeWidth={1.5} aria-hidden="true" />}
          <input
            type="file"
            className="hidden"
            aria-label={t.document_id ? "Reemplazar documento" : "Subir documento"}
            onChange={(e) => e.target.files?.[0] && onUpload?.(t, e.target.files[0])}
          />
        </label>
      )}
      {onReopenTask && done && (
        <Button variant="outline" size="sm" className="shrink-0 -my-1.5" onClick={() => onReopenTask(t)} aria-label={`Reabrir ${t.title}`}>
          <RotateCcw size={13} strokeWidth={1.5} className="mr-1.5" aria-hidden="true" /> Reabrir
        </Button>
      )}
      {onEditTask && manage && (
        <Button variant="ghost" size="icon" className="h-11 w-11 -m-3 shrink-0" onClick={() => onEditTask(t)} aria-label={`Editar ${t.title}`}>
          <Pencil size={13} strokeWidth={1.5} />
        </Button>
      )}
      {onCancelTask && manage && (
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 -m-3 shrink-0 text-muted-foreground hover:text-destructive-dark"
          onClick={() => onCancelTask(t)}
          aria-label={`Cancelar tarea ${t.title}`}
        >
          <Trash2 size={13} strokeWidth={1.5} />
        </Button>
      )}
      <button
        onClick={() => onOpenTask(t)}
        className="inline-flex min-h-11 min-w-11 -m-3 items-center justify-center text-muted-foreground hover:text-foreground transition-all"
        aria-label={`Info sobre ${t.title}`}
      >
        <Info size={14} strokeWidth={1.5} />
      </button>
    </li>
  );
}

// Overflow-x-auto, no overflow-hidden (regla CLAUDE.md): una fila con checkbox, título, badge y varias
// acciones puede no entrar en 375 px.
function Rows({ tasks, ...actions }: RowActions & { tasks: RoadmapTask[] }) {
  return (
    <div className="overflow-x-auto">
      <ul>
        {tasks.map((t) => (
          <TaskRow key={t.startup_task_id} t={t} {...actions} />
        ))}
      </ul>
    </div>
  );
}

/** Lista simple (sin grupos) en una tarjeta: pestaña Tasks de la empresa del lado fondo. */
export function RoadmapTaskList({ tasks, ...actions }: RowActions & { tasks: RoadmapTask[] }) {
  return (
    <div className="border border-border rounded-lg bg-card">
      <Rows tasks={tasks} {...actions} />
    </div>
  );
}

/**
 * Un grupo de la vista de la startup (un fondo, "Mis tareas" o "De CloudValley"): encabezado con conteos,
 * pendientes primero y cumplidas colapsadas debajo.
 */
export function RoadmapTaskGroupSection({ group, ...actions }: RowActions & { group: TaskGroup<RoadmapTask> }) {
  const [showDone, setShowDone] = useState(false);
  const pending = group.tasks.filter((t) => !isDone(t));
  const done = group.tasks.filter(isDone);
  const parts = [
    `${group.pending} pendiente${group.pending === 1 ? "" : "s"}`,
    group.overdue > 0 ? `${group.overdue} vencida${group.overdue === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  const headingId = `grupo-${group.key}`;
  return (
    <section aria-labelledby={headingId} className="border border-border rounded-lg bg-card">
      <div className="px-4 py-[13px] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-surface/60 rounded-t-lg">
        <h2 id={headingId} className="text-sm font-medium">
          {group.name}
        </h2>
        <span className={cn("text-xs tabular-nums", group.overdue > 0 ? "text-destructive-dark font-medium" : "text-muted-foreground")}>
          {parts.join(", ")}
        </span>
      </div>
      <div className="border-t border-border">
        {pending.length > 0 ? (
          <Rows tasks={pending} {...actions} />
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">No tienes tareas pendientes en este grupo.</p>
        )}
        {done.length > 0 && (
          <div className="border-t border-border">
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              aria-expanded={showDone}
              className="flex w-full min-h-11 items-center gap-1.5 px-4 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <ChevronDown size={14} strokeWidth={1.5} className={cn("transition-transform", showDone && "rotate-180")} aria-hidden="true" />
              Cumplidas ({done.length})
            </button>
            {showDone && <Rows tasks={done} {...actions} />}
          </div>
        )}
      </div>
    </section>
  );
}
