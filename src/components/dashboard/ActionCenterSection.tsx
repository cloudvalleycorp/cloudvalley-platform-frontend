import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { groupStartupTasks, isFundTask } from "@/lib/tasks";
import { ActionLink, Button, Card, TaskList, TaskRow } from "@/components/ds";
import { SkeletonSection } from "@/components/SkeletonSection";
import { dueLabel, type RoadmapTask } from "@/lib/roadmap";

type Props = {
  tasks: RoadmapTask[];
  loading: boolean;
  onToggleDone: (task: RoadmapTask) => void | Promise<unknown>;
};

// Qué tengo pendiente (D83): las pendientes agrupadas como en Roadmap, un grupo por fondo (con su nombre),
// luego "Mis tareas" y "De CloudValley". Se muestran hasta MAX_VISIBLE; el resto está en Roadmap.
// Cumplir una tarea del fondo es definitivo, así que se confirma antes.
const MAX_VISIBLE = 8;

export function ActionCenterSection({ tasks, loading, onToggleDone }: Props) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState<RoadmapTask | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const pendingAll = tasks.filter((t) => t.status !== "done");
  const groups = groupStartupTasks(pendingAll);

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

  let budget = MAX_VISIBLE;
  const visible = groups
    .map((g) => {
      const rows = g.tasks.slice(0, Math.max(budget, 0));
      budget -= rows.length;
      return { g, rows };
    })
    .filter((v) => v.rows.length > 0);
  const hiddenCount = pendingAll.length - visible.reduce((n, v) => n + v.rows.length, 0);

  // Sin tareas pendientes la tarjeta sigue a la vista: explica qué se verá aquí y lleva a Roadmap (antes desaparecía sin avisar).
  if (!loading && pendingAll.length === 0) {
    return (
      <Card title="Qué tengo pendiente">
        <p className="text-base text-text">No tienes tareas pendientes.</p>
        <p className="text-base text-text-secondary">Aquí verás las tareas que te pida un fondo y las que crees en tu Roadmap, para saber qué hacer ahora.</p>
        <div>
          <Button asChild variant="secondary" size="sm">
            <Link to="/roadmap">Ir a Roadmap</Link>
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
          {visible.map(({ g, rows }) => (
            <div key={g.key}>
              <h3 className="text-xs font-medium text-text-secondary">{g.name}</h3>
              <TaskList>
                {rows.map((t) => (
                  <TaskRow
                    key={t.startup_task_id}
                    label={t.title}
                    area={dueLabel(t.due_date, t.is_overdue) ?? undefined}
                    done={false}
                    disabled={busy.has(t.startup_task_id)}
                    onDoneChange={() => request(t)}
                    onOpen={() => navigate(`/roadmap?task=${encodeURIComponent(t.startup_task_id)}`)}
                  />
                ))}
              </TaskList>
            </div>
          ))}
          {hiddenCount > 0 && (
            <div>
              <ActionLink asChild>
                <Link to="/roadmap">Ver las {hiddenCount} restantes en Roadmap</Link>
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
