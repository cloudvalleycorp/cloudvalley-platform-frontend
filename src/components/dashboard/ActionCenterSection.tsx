import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { groupStartupTasks, isFundTask } from "@/lib/tasks";
import { ListTodo } from "lucide-react";
import { SectionCard } from "@/components/SectionCard";
import { EmptyState } from "@/components/EmptyState";
import { Checkbox } from "@/components/ui/checkbox";
import { SkeletonSection } from "@/components/SkeletonSection";
import { dueLabel, type RoadmapTask } from "@/lib/roadmap";
import { cn } from "@/lib/utils";

type Props = {
  tasks: RoadmapTask[];
  loading: boolean;
  currentUserId: string | null;
  onToggleDone: (task: RoadmapTask) => void | Promise<unknown>;
};

// showRequester=false en el grupo "Tareas propias" — ahí requested_by_name
// es siempre el propio founder mirando la pantalla, "Pedida por vos mismo"
// no aporta nada (bug de UX real encontrado en vivo 2026-09-08, recién
// visible ahora que requested_by_user_id llega poblado de verdad).
function TaskRow({
  task,
  onToggleDone,
  busy = false,
  showRequester = true,
}: {
  task: RoadmapTask;
  onToggleDone: (task: RoadmapTask) => void;
  busy?: boolean;
  showRequester?: boolean;
}) {
  const due = dueLabel(task.due_date, task.is_overdue);
  const requester = showRequester ? task.requested_by_name : null;
  return (
    <div className="flex items-start gap-3 py-2.5 border-t border-border first:border-t-0">
      <Checkbox className="mt-0.5" checked={false} disabled={busy} onCheckedChange={() => onToggleDone(task)} aria-label={`Marcar "${task.title}" como hecha`} />
      <Link to={`/roadmap?task=${encodeURIComponent(task.startup_task_id)}`} className="flex-1 min-w-0 hover:underline underline-offset-2">
        <p className="text-sm">{task.title}</p>
        {(due || requester) && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {requester && <span>Pedida por {requester}</span>}
            {requester && due && <span className="mx-1.5 text-border">·</span>}
            {due && <span className={cn(task.is_overdue && "text-destructive-dark font-medium")}>{due}</span>}
          </p>
        )}
      </Link>
    </div>
  );
}

// Qué tengo pendiente (D83): las pendientes agrupadas como en Roadmap, un grupo por fondo (con su nombre),
// luego "Mis tareas" y "De CloudValley". Se muestran hasta MAX_VISIBLE; el resto está en Roadmap.
// Cumplir una tarea del fondo es definitivo, así que se confirma antes.
const MAX_VISIBLE = 8;

export function ActionCenterSection({ tasks, loading, currentUserId, onToggleDone }: Props) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState<RoadmapTask | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const pendingAll = tasks.filter((t) => t.status !== "done");
  const groups = groupStartupTasks(pendingAll, currentUserId);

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

  return (
    <SectionCard
      padding="sm"
      title="Qué tengo pendiente"
      description={pendingAll.length > 0 ? `${pendingAll.length} tarea${pendingAll.length === 1 ? "" : "s"}` : undefined}
    >
      {loading ? (
        <SkeletonSection rows={3} columns={1} />
      ) : pendingAll.length === 0 ? (
        <EmptyState
          bordered={false}
          icon={ListTodo}
          title="No tenés tareas pendientes."
          description="Cuando un fondo te pida una tarea, la vas a ver acá. El resto está en tu Roadmap."
          action={{ label: "Ver Roadmap", onClick: () => navigate("/roadmap") }}
        />
      ) : (
        <div className="space-y-5">
          {visible.map(({ g, rows }) => (
            <div key={g.key}>
              <p className="text-[0.6875rem] font-medium uppercase tracking-wide text-muted-foreground mb-1">{g.name}</p>
              {rows.map((t) => (
                <TaskRow key={t.startup_task_id} task={t} onToggleDone={request} busy={busy.has(t.startup_task_id)} showRequester={g.kind === "fund"} />
              ))}
            </div>
          ))}
          {hiddenCount > 0 && (
            <Link to="/roadmap" className="text-xs font-medium text-primary-dark hover:underline inline-flex min-h-[1.5rem] items-center">
              Ver las {hiddenCount} restantes en Roadmap →
            </Link>
          )}
        </div>
      )}
      <ConfirmationDialog
        open={!!confirming}
        onOpenChange={(o) => !o && setConfirming(null)}
        title="Marcar como cumplida"
        description={
          confirming
            ? `Marcás "${confirming.title}" como cumplida y le avisamos a ${confirming.fund_name ?? "el fondo"}. Es definitivo: solo el fondo puede volver a abrirla.`
            : ""
        }
        confirmLabel="Marcar como cumplida"
        onConfirm={() => {
          const t = confirming;
          setConfirming(null);
          if (t) void complete(t);
        }}
      />
    </SectionCard>
  );
}
