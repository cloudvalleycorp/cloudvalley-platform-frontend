import { useState } from "react";
import { Link } from "react-router-dom";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { groupStartupTasks, isFundTask, sortTasks } from "@/lib/tasks";
import { ActionLink, Button, Card, TaskList, TaskRow } from "@/components/ds";
import { SkeletonSection } from "@/components/SkeletonSection";
import { CRITICALITY_LABELS, dueLabel, type RoadmapTask } from "@/lib/roadmap";

type Props = {
  tasks: RoadmapTask[];
  loading: boolean;
  onToggleDone: (task: RoadmapTask) => void | Promise<unknown>;
  // Abre el detalle como panel sobre el Dashboard, sin cambiar de página (FND-33).
  onOpenTask: (task: RoadmapTask) => void;
};

// Qué tengo pendiente (D83): las pendientes agrupadas como en Roadmap, un grupo por fondo (con su nombre),
// luego "Mis tareas" y "De CloudValley". Se muestran MAX_VISIBLE: primero se ordena una lista global (vencidas de
// todos los grupos primero, luego el orden único de `compareTasks`), se toman las primeras y recién entonces se
// reagrupa. Así una vencida de cualquier grupo nunca queda fuera por culpa del orden de los grupos.
// Cumplir una tarea del fondo es definitivo, así que se confirma antes.
const MAX_VISIBLE = 8;

// Pill de cada fila: la prioridad solo si es Crítica, más el vencimiento ("Crítica · Vence en 3 días").
// Recomendada y Opcional solo muestran el vencimiento.
function areaLabel(t: RoadmapTask): string | undefined {
  const parts = [t.criticality === "critical" ? CRITICALITY_LABELS.critical : null, dueLabel(t.due_date, t.is_overdue)].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export function ActionCenterSection({ tasks, loading, onToggleDone, onOpenTask }: Props) {
  const [confirming, setConfirming] = useState<RoadmapTask | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const pendingAll = tasks.filter((t) => t.status !== "done");
  const shown = sortTasks(pendingAll).slice(0, MAX_VISIBLE);
  const groups = groupStartupTasks(shown);

  const complete = async (task: RoadmapTask) => {
    setBusy((prev) => new Set(prev).add(task.startup_task_id));
    try {
      await onToggleDone(task);
    } finally {
      setBusy((prev) => {
        const n = new Set(prev);
        n.delete(task.startup_task_id);
        return n;
      });
    }
  };
  const request = (task: RoadmapTask) => (isFundTask(task) ? setConfirming(task) : void complete(task));

  const hiddenCount = pendingAll.length - shown.length;

  // Sin tareas pendientes la tarjeta sigue a la vista: explica qué se verá aquí y lleva a Roadmap (antes desaparecía sin avisar).
  if (!loading && pendingAll.length === 0) {
    return (
      <Card title="Qué tengo pendiente">
        <p className="text-base text-text">No tienes tareas pendientes.</p>
        <p className="text-base text-text-secondary">Aquí verás las tareas que te pida un fondo y las que crees en Tareas, para saber qué hacer ahora.</p>
        <div>
          <Button asChild variant="secondary" size="sm">
            <Link to="/roadmap">Ir a Tareas</Link>
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card title="Qué tengo pendiente">
      {loading ? (
        <SkeletonSection rows={3} columns={1} />
      ) : (
        <>
          <p className="text-xs text-text-secondary">
            {pendingAll.length} tarea{pendingAll.length === 1 ? "" : "s"}
          </p>
          {groups.map((g) => (
            <div key={g.key}>
              <h3 className="text-xs font-medium text-text-secondary">{g.name}</h3>
              <TaskList>
                {g.tasks.map((t) => (
                  <TaskRow
                    key={t.startup_task_id}
                    label={t.title}
                    area={areaLabel(t)}
                    areaTone={t.is_overdue ? "warning" : "neutral"}
                    done={false}
                    disabled={busy.has(t.startup_task_id)}
                    onDoneChange={() => request(t)}
                    onOpen={() => onOpenTask(t)}
                  />
                ))}
              </TaskList>
            </div>
          ))}
          {hiddenCount > 0 && (
            <div>
              <ActionLink asChild>
                <Link to="/roadmap">Ver las {hiddenCount} restantes en Tareas</Link>
              </ActionLink>
            </div>
          )}
        </>
      )}
      <ConfirmationDialog
        open={!!confirming}
        onOpenChange={(o) => !o && setConfirming(null)}
        title="Marcar como cumplida"
        description={
          confirming
            ? `Marcas "${confirming.title}" como cumplida y le avisamos a ${confirming.fund_name ?? "el fondo"}. Es definitivo: solo el fondo puede volver a abrirla.`
            : ""
        }
        confirmLabel="Marcar como cumplida"
        onConfirm={() => {
          const t = confirming;
          setConfirming(null);
          if (t) void complete(t);
        }}
      />
    </Card>
  );
}
