import { Link } from "react-router-dom";
import { CheckCircle2, FileBarChart, Flag, Pencil, RefreshCw, Upload } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { ActionLink, Badge, Button } from "@/components/ds";
import { UploadAction } from "@/components/roadmap/RoadmapTaskList";
import { CRITICALITY_LABELS, dueLabel, type RoadmapTask } from "@/lib/roadmap";
import { EVIDENCE_NOT_SHARED_MESSAGE, completionLabel, formatLongDate, isDone, reopenedLabel } from "@/lib/tasks";

type Props = {
  task: RoadmapTask | null;
  onClose: () => void;
  // Presente SOLO cuando quien mira esto puede editar/eliminar esta tarea
  // puntual — una tarea propia del founder (requested_by_user_id === su
  // propio id, ver Roadmap.tsx). Ausente en cualquier otro caso (investor
  // viendo cualquier tarea, founder viendo una tarea de catálogo o pedida
  // por un fondo), que siguen siendo de solo lectura como siempre — antes de
  // esto NINGUNA tarea propia se podía editar ni eliminar una vez creada,
  // un callejón sin salida real si el founder se equivocaba de pilar/título
  // o quería sacarla (encontrado en vivo 2026-09-05).
  ownTaskActions?: { onEdit: () => void; onDelete: () => void };
  // Presente SOLO en la vista de la startup (FND-06): la acción que cumple la tarea según lo que pide.
  // Ausente en la vista del fondo, que no cumple tareas. Ocultar o deshabilitar no es autorización:
  // el servidor igual rechaza la escritura.
  startupActions?: {
    // Subir el documento aquí mismo (Tareas).
    onUpload?: (task: RoadmapTask, file: File) => void;
    // Si no se sube aquí (Dashboard), enlace a la tarea en Tareas, donde sí se sube (ADR-0098).
    uploadLink?: (task: RoadmapTask) => string;
    // Solo lectura del plan: explica por qué no hay acción de subida (useReadOnly).
    writeBlockedReason?: string | null;
  };
};

const SECTION_TITLE = "text-base font-medium text-text-secondary";

// Tarea sin detalle (ADR-0024): qué se vería, para qué sirve y quién puede agregarlo. Con acciones propias,
// el botón "Editar tarea" está al pie.
function missingDetailText(task: RoadmapTask, canEdit: boolean): string {
  const intro = "Aquí verías el detalle de la tarea, para saber qué hay que hacer.";
  if (canEdit) return `${intro} Agrega una descripción con el botón Editar tarea.`;
  if (task.scope === "fund") return `${intro} Solo ${task.fund_name?.trim() || "el fondo que la pidió"} puede agregarlo.`;
  if (task.scope === "startup") return `${intro} Lo puede agregar quien creó la tarea.`;
  return `${intro} Lo agrega el equipo de CloudValley.`;
}

// Cómo se cumple la tarea, según lo que el servidor dice que pide (requires_doc, requires_report).
function criterionText(task: RoadmapTask, startupView: boolean): string {
  if (task.requires_doc && task.requires_report) return "Se cumple subiendo un documento al Data Room y compartiendo un reporte.";
  if (task.requires_doc) return "Se cumple subiendo un documento al Data Room.";
  if (task.requires_report) return "Se cumple creando y compartiendo un reporte.";
  return startupView ? "Se cumple cuando la marcas como cumplida." : "La startup la marca como cumplida.";
}

function statusText(task: RoadmapTask): string {
  if (isDone(task)) return "Cumplida";
  return task.is_overdue ? "Vencida" : "Pendiente";
}

// Detalle de una tarea (por qué importa / cómo hacerlo) — de solo lectura
// para todos salvo que el caller pase ownTaskActions, ver arriba. Extraído
// de Roadmap.tsx para no duplicarlo entre founder e investor.
export function RoadmapTaskDetailSheet({ task, onClose, ownTaskActions, startupActions }: Props) {
  const startupView = !!startupActions;
  return (
    <Sheet open={!!task} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader className="pr-8 text-left">
          <SheetTitle>{task?.title}</SheetTitle>
          <SheetDescription>{task?.description}</SheetDescription>
        </SheetHeader>
        {task && (
          <div className="mt-6 flex flex-col gap-6">
            <div className="flex flex-col gap-2 text-base text-text">
              <dl className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <dt className="text-text-secondary">Prioridad</dt>
                  <dd>
                    <Badge variant="neutral" icon={task.criticality === "critical" ? <Flag aria-hidden="true" /> : undefined}>
                      {CRITICALITY_LABELS[task.criticality]}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="text-text-secondary">Estado</dt>
                  <dd>
                    {!isDone(task) && task.is_overdue ? <Badge variant="warning">{statusText(task)}</Badge> : statusText(task)}
                  </dd>
                </div>
                {task.fund_name && (
                  <div className="flex gap-2">
                    <dt className="text-text-secondary">Fondo</dt>
                    <dd>{task.fund_name}</dd>
                  </div>
                )}
                {task.requested_by_name && (
                  <div className="flex gap-2">
                    <dt className="text-text-secondary">Pedida por</dt>
                    <dd>{task.requested_by_name}</dd>
                  </div>
                )}
                {task.due_date && !isDone(task) && (
                  <div className="flex gap-2">
                    <dt className="text-text-secondary">Vence</dt>
                    <dd>
                      {formatLongDate(task.due_date)} ({dueLabel(task.due_date, task.is_overdue)?.toLowerCase()})
                    </dd>
                  </div>
                )}
              </dl>
              {isDone(task) && (
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-text-secondary" strokeWidth={1.5} aria-hidden="true" />
                  {completionLabel(task)}
                </p>
              )}
              {isDone(task) && task.evidence_not_shared && <p className="text-text-secondary">{EVIDENCE_NOT_SHARED_MESSAGE}.</p>}
              {reopenedLabel(task) && <p className="text-text-secondary">{reopenedLabel(task)}</p>}
            </div>
            <div className="flex flex-col gap-2">
              <h3 className={SECTION_TITLE}>Cómo se cumple</h3>
              <p className="text-base text-text">{criterionText(task, startupView)}</p>
              {startupActions && !isDone(task) && (task.requires_doc || task.requires_report) && (
                <div className="flex flex-col items-start gap-6 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  {task.requires_doc &&
                    (startupActions.writeBlockedReason ? (
                      <p className="text-base text-text-secondary">{startupActions.writeBlockedReason}</p>
                    ) : startupActions.onUpload ? (
                      <UploadAction task={task} onUpload={startupActions.onUpload} />
                    ) : startupActions.uploadLink ? (
                      <ActionLink asChild>
                        <Link to={startupActions.uploadLink(task)}>
                          {task.document_id ? <RefreshCw aria-hidden="true" /> : <Upload aria-hidden="true" />}
                          {task.document_id ? "Reemplazar en Tareas" : "Subir en Tareas"}
                        </Link>
                      </ActionLink>
                    ) : null)}
                  {task.requires_report &&
                    (startupActions.writeBlockedReason ? (
                      !task.requires_doc && <p className="text-base text-text-secondary">{startupActions.writeBlockedReason}</p>
                    ) : (
                      <ActionLink asChild>
                        <Link to="/reporting" aria-label={`Ir a Reporting para completar ${task.title}`}>
                          <FileBarChart aria-hidden="true" />
                          Ir a Reporting
                        </Link>
                      </ActionLink>
                    ))}
                </div>
              )}
            </div>
            {task.why_it_matters && (
              <div className="flex flex-col gap-2">
                <h3 className={SECTION_TITLE}>Por qué importa</h3>
                <p className="text-base text-text">{task.why_it_matters}</p>
              </div>
            )}
            {task.how_to_do_it && (
              <div className="flex flex-col gap-2">
                <h3 className={SECTION_TITLE}>Cómo hacerlo</h3>
                <p className="text-base text-text">{task.how_to_do_it}</p>
              </div>
            )}
            {!task.description && !task.why_it_matters && !task.how_to_do_it && (
              <p className="text-base text-text-secondary">{missingDetailText(task, !!ownTaskActions)}</p>
            )}
          </div>
        )}
        {task && ownTaskActions && (
          <SheetFooter className="mt-6 gap-3 sm:justify-start sm:space-x-0">
            <Button icon={<Pencil aria-hidden="true" />} onClick={ownTaskActions.onEdit}>
              Editar tarea
            </Button>
            <Button variant="danger" onClick={ownTaskActions.onDelete}>
              Eliminar tarea
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
