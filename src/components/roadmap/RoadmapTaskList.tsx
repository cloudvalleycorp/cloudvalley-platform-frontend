import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Upload, RefreshCw, FileBarChart, CheckCircle2, Circle, Pencil, Trash2, ChevronDown, RotateCcw } from "lucide-react";
import { ActionLink, Badge, Button, Card, CardRow, CardRows, CheckboxBox, IconButton, TaskListEmpty } from "@/components/ds";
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

export function UploadAction({ task, onUpload }: { task: RoadmapTask; onUpload?: (task: RoadmapTask, file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const label = task.document_id ? "Reemplazar documento" : "Subir documento";
  return (
    <>
      <Button
        size="sm"
        icon={task.document_id ? <RefreshCw aria-hidden="true" /> : <Upload aria-hidden="true" />}
        onClick={() => inputRef.current?.click()}
        aria-label={`${label}: ${task.title}`}
      >
        {label}
      </Button>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => e.target.files?.[0] && onUpload?.(task, e.target.files[0])}
      />
    </>
  );
}

// Fila de la sección: sigue las medidas de TaskRow del catálogo, que no admite línea de contexto ni acciones.
function RoadmapRow({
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
  // La startup elimina sus tareas; el fondo cancela lo que pidió.
  const removeLabel = readOnly ? "Cancelar tarea" : "Eliminar tarea";
  return (
    <CardRow className="flex-wrap">
      <span className="flex shrink-0 self-start pt-1">
        {readOnly ? (
          done ? (
            <CheckCircle2 className="h-5 w-5 text-text-secondary" strokeWidth={1.5} aria-label="Cumplida" />
          ) : (
            <Circle className="h-5 w-5 text-text-muted" strokeWidth={1.5} aria-label="Pendiente" />
          )
        ) : (
          <CheckboxBox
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
      </span>
      <div className="flex min-w-0 flex-1 basis-1/2 flex-col items-start gap-1 break-words">
        <button
          type="button"
          onClick={() => onOpenTask(t)}
          className={cn(
            "hit-target rounded-btn text-left text-md leading-snug underline-offset-4 hover:underline focus-visible:shadow-focus focus-visible:ring-0 focus-visible:ring-offset-0",
            done ? "text-text-muted line-through" : "text-text",
          )}
        >
          {t.title}
        </button>
        {(due || requester || completed) && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-text-secondary">
            {requester && <span>Pedida por {requester}</span>}
            {due && (t.is_overdue ? <Badge variant="warning">{due}</Badge> : <span>{due}</span>)}
            {completed && <span>{completed}</span>}
          </p>
        )}
        {done && t.evidence_not_shared && <p className="text-base text-text-secondary">{EVIDENCE_NOT_SHARED_MESSAGE}.</p>}
      </div>
      {/* En teléfono baja a una segunda línea para que el título tenga todo el ancho. */}
      <div className="flex w-full flex-wrap items-center gap-3 pl-8 sm:w-auto sm:justify-end sm:pl-0">
        <Badge variant="neutral" className="mr-auto sm:mr-0">
          {CRITICALITY_LABELS[t.criticality]}
        </Badge>
        {t.requires_report && !readOnly && !done && (
          <ActionLink asChild>
            <Link to="/reporting" title="Se completa creando y compartiendo un reporte" aria-label={`Ir a Reporting para completar ${t.title}`}>
              <FileBarChart aria-hidden="true" />
              Ir a Reporting
            </Link>
          </ActionLink>
        )}
        {t.requires_doc && !readOnly && !done && <UploadAction task={t} onUpload={onUpload} />}
        {onReopenTask && done && (
          <Button size="sm" icon={<RotateCcw aria-hidden="true" />} onClick={() => onReopenTask(t)} aria-label={`Reabrir ${t.title}`}>
            Reabrir
          </Button>
        )}
        {onEditTask && manage && (
          <IconButton variant="ghost" size="sm" icon={<Pencil aria-hidden="true" />} label={`Editar ${t.title}`} onClick={() => onEditTask(t)} />
        )}
        {onCancelTask && manage && (
          <IconButton
            variant="danger"
            size="sm"
            icon={<Trash2 aria-hidden="true" />}
            label={`${removeLabel} ${t.title}`}
            onClick={() => onCancelTask(t)}
          />
        )}
      </div>
    </CardRow>
  );
}

// Sin scroll horizontal: la fila baja las acciones de línea y no recorta el foco ni el área táctil.
function Rows({ tasks, ...actions }: RowActions & { tasks: RoadmapTask[] }) {
  return (
    <CardRows>
      {tasks.map((t) => (
        <RoadmapRow key={t.startup_task_id} t={t} {...actions} />
      ))}
    </CardRows>
  );
}

/** Lista simple (sin grupos) en una tarjeta: pestaña Tasks de la empresa del lado fondo. */
export function RoadmapTaskList({ tasks, ...actions }: RowActions & { tasks: RoadmapTask[] }) {
  return (
    <Card>
      <Rows tasks={tasks} {...actions} />
    </Card>
  );
}

// Grupo sin pendientes: qué aparece ahí, para qué sirve y quién puede sumar tareas (ADR-0024).
const EMPTY_GROUP_TEXT: Record<TaskGroup<RoadmapTask>["kind"], string> = {
  fund: "Hoy no tienes pendientes con este fondo. Si te pide otra tarea, la verás aquí para saber qué espera de ti. Solo el fondo puede sumarla.",
  mine: "Hoy no tienes tareas propias pendientes. Aquí verás las que agregues, para no perder de vista lo que te falta preparar.",
  catalog:
    "Hoy no tienes pendientes de CloudValley. Si el equipo de CloudValley suma una tarea, la verás aquí para seguir preparando tu startup.",
  startup: "Aquí verás las tareas pendientes de esta startup, para saber qué le falta entregar.",
};

/**
 * Un grupo de la vista de la startup (un fondo, "Mis tareas" o "De CloudValley"): encabezado con conteos,
 * pendientes primero y cumplidas colapsadas debajo.
 */
export function RoadmapTaskGroupSection({
  group,
  onAddTask,
  addBlockedReason,
  ...actions
}: RowActions & {
  group: TaskGroup<RoadmapTask>;
  // Solo para el vacío de "Mis tareas": el alta que ya ofrece la pantalla, o por qué quien mira no puede usarla.
  onAddTask?: () => void;
  addBlockedReason?: string | null;
}) {
  const [showDone, setShowDone] = useState(false);
  const pending = group.tasks.filter((t) => !isDone(t));
  const done = group.tasks.filter(isDone);
  return (
    <Card title={group.name} aria-label={group.name}>
      {pending.length > 0 ? (
        <>
          <p className="flex flex-wrap items-center gap-2 text-base tabular-nums text-text-secondary">
            <span>
              {group.pending} pendiente{group.pending === 1 ? "" : "s"}
            </span>
            {group.overdue > 0 && (
              <Badge variant="warning">
                {group.overdue} vencida{group.overdue === 1 ? "" : "s"}
              </Badge>
            )}
          </p>
          <Rows tasks={pending} {...actions} />
        </>
      ) : (
        <div className="flex flex-col items-start gap-1">
          <TaskListEmpty>
            {EMPTY_GROUP_TEXT[group.kind]}
            {group.kind === "mine" && addBlockedReason ? ` ${addBlockedReason}` : ""}
          </TaskListEmpty>
          {group.kind === "mine" && onAddTask && !addBlockedReason && (
            <Button size="sm" onClick={onAddTask}>
              Agregar tarea propia
            </Button>
          )}
        </div>
      )}
      {done.length > 0 && (
        <div className="flex flex-col items-start gap-1 border-t border-border pt-3">
          <Button
            variant="ghost"
            size="sm"
            icon={<ChevronDown className={cn(showDone && "rotate-180")} aria-hidden="true" />}
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
          >
            Cumplidas ({done.length})
          </Button>
          {showDone && (
            <div className="w-full">
              <Rows tasks={done} {...actions} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
