import { useUrlState } from "@/hooks/useUrlState";
import { useMemo, useState } from "react";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LoadingState } from "@/components/LoadingState";
import { Button } from "@/components/ui/button";
import { AddRoadmapTaskDialog } from "@/components/roadmap/AddRoadmapTaskDialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { SegmentFilterSelect } from "@/components/investor/SegmentFilterSelect";
import { usePortfolioTasks } from "@/hooks/usePortfolioTasks";
import { useSegmentFilter } from "@/hooks/useSegmentFilter";
import { useDeleteStartupTask } from "@/hooks/useDeleteStartupTask";
import { useReopenTask } from "@/hooks/useReopenTask";
import { CRITICALITY_LABELS, dueLabel } from "@/lib/roadmap";
import {
  TASK_FILTERS,
  EVIDENCE_NOT_SHARED_MESSAGE,
  completionLabel,
  reopenedLabel,
  groupTasksByStartup,
  isDone,
  matchesFilter,
  truncatedBy,
  type TaskFilter,
} from "@/lib/tasks";
import type { PortfolioTask } from "@/lib/portfolioIntelligence";
import { ListTodo, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

function taskHref(task: PortfolioTask): string {
  // Sin enlace a una evidencia que el fondo ya no puede abrir: se va a las tareas de la startup.
  if (task.evidence_not_shared) return `/companies/${task.company_id}?tab=tasks`;
  if (task.related_report_id) return `/companies/${task.company_id}?tab=updates&report=${task.related_report_id}`;
  if (task.related_document_id) return `/companies/${task.company_id}?tab=data-room&doc=${task.related_document_id}`;
  return `/companies/${task.company_id}?tab=tasks`;
}

// Tareas de todo el portfolio (/tasks), agrupadas por startup y con un solo filtro de estado en ?filtro=
// (D83, D84). La pestaña Tasks de la empresa muestra la lista de una sola startup.
export default function InvestorTasks() {
  const { user, loading, role, fund_id, portfolio_company_ids, portfolio_company_names, email } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // Otro perfil (startup o admin) en una pantalla de fondo: se explica, no se muestra su correo ni se redirige en silencio.
  if (role && role !== "investor") return <WrongRoleScreen />;

  if (!fund_id) {
    if (!dismissed || reopen) {
      return (
        <AppLayout>
          <NoMembershipScreen role="investor" email={email} onDismiss={() => { setDismissed(true); setReopen(false); }} />
        </AppLayout>
      );
    }
    return (
      <AppLayout>
        <div className="max-w-6xl mx-auto px-8 py-12">
          <NoMembershipBanner role="investor" onOpen={() => setReopen(true)} />
          <EmptyState icon={ListTodo} title="Todavía no hay nada para mostrar." description="Vas a ver las tareas de tu portfolio apenas te unas a un fondo." />
        </div>
      </AppLayout>
    );
  }

  const companies = portfolio_company_ids.map((id, i) => ({ id, name: portfolio_company_names[i] ?? "Sin dato" }));
  return <InvestorTasksContent companies={companies} />;
}

const FILTER_KEYS = TASK_FILTERS.map((f) => f.key);
const PAGE_SIZE = 200;

function InvestorTasksContent({ companies }: { companies: { id: string; name: string }[] }) {
  const navigate = useNavigate();
  const [filter, setFilter] = useUrlState<TaskFilter>("filtro", "pending", {
    allowed: FILTER_KEYS,
    replace: true,
    notice: (v) => `No reconocemos el filtro "${v}". Mostramos las pendientes.`,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<PortfolioTask | null>(null);
  const [canceling, setCanceling] = useState<PortfolioTask | null>(null);
  const { segments, selectedSegmentId, setSelectedSegmentId } = useSegmentFilter(companies);
  const { deleteTask, deleting: cancelingSubmit } = useDeleteStartupTask();
  const { reopenTask, reopening } = useReopenTask();

  const { tasks, total, loading, isError: tasksFailed, errorStatus: tasksStatus, retry: retryTasks } = usePortfolioTasks({
    page_size: PAGE_SIZE,
    segment_id: selectedSegmentId,
  });
  useUnauthorizedRedirect(tasksStatus);
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["portfolio-tasks"] });

  const groups = useMemo(() => groupTasksByStartup(tasks.filter((t) => matchesFilter(t, filter))), [tasks, filter]);

  const overdueCount = tasks.filter((t) => !isDone(t) && t.is_overdue).length;
  const pendingCount = tasks.filter((t) => !isDone(t)).length;
  const hidden = truncatedBy(total, tasks.length);

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 space-y-6">
        <PageHeader
          title="Tasks"
          subtitle={`${pendingCount} pendiente${pendingCount === 1 ? "" : "s"} · ${overdueCount} vencida${overdueCount === 1 ? "" : "s"}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SegmentFilterSelect segments={segments} value={selectedSegmentId} onChange={setSelectedSegmentId} />
              {companies.length > 0 && (
                <Button onClick={() => setCreating(true)}>
                  <Plus size={14} strokeWidth={1.5} className="mr-2" /> Pedir una tarea
                </Button>
              )}
            </div>
          }
        />

        {companies.length === 0 ? (
          <EmptyState
            icon={ListTodo}
            title="Tu fondo todavía no tiene startups conectadas."
            description="Cuando se conecte una startup, vas a poder pedirle tareas desde aquí. Las conexiones se gestionan desde Conexiones."
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1 border-b border-border" role="group" aria-label="Filtrar por estado">
              {TASK_FILTERS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setFilter(t.key)}
                  aria-current={filter === t.key ? "true" : undefined}
                  className={cn(
                    "px-3 min-h-11 text-sm border-b-2 -mb-px transition-colors",
                    filter === t.key
                      ? "border-foreground text-foreground font-medium"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {loading ? (
              <LoadingState variant="centered" className="py-16" />
            ) : tasksFailed ? (
              tasksStatus === 401 ? null : <LoadError what="las tareas" status={tasksStatus} onRetry={retryTasks} forbiddenHint="Pídele acceso a la startup." />
            ) : tasks.length === 0 ? (
              <EmptyState
                icon={ListTodo}
                title="Todavía no pediste tareas."
                description="Pídele una tarea a una startup de tu portfolio y la va a ver en su Roadmap con el nombre de tu fondo. Le avisamos por correo."
                action={{ label: "Pedir una tarea", onClick: () => setCreating(true) }}
              />
            ) : groups.length === 0 ? (
              <EmptyState
                icon={ListTodo}
                title="Sin tareas aquí."
                description="No hay tareas que coincidan con este filtro."
                action={{ label: "Ver todas", onClick: () => setFilter("all") }}
              />
            ) : (
              <div className="space-y-4">
                {hidden > 0 && (
                  <p role="status" className="text-sm text-muted-foreground">
                    Mostramos las primeras {tasks.length} de {total} tareas. Filtra por segmento para ver el resto.
                  </p>
                )}
                {groups.map((g) => {
                  const companyId = g.key.replace(/^startup:/, "");
                  const headingId = `grupo-${g.key}`;
                  return (
                    <section key={g.key} aria-labelledby={headingId} className="border border-border rounded-lg bg-card">
                      <div className="px-4 py-[13px] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-surface/60 rounded-t-lg">
                        <h2 id={headingId} className="text-sm font-medium">
                          <Link to={`/companies/${companyId}?tab=tasks`} className="hover:underline underline-offset-2">
                            {g.name}
                          </Link>
                        </h2>
                        <span className={cn("text-xs tabular-nums", g.overdue > 0 ? "text-destructive-dark font-medium" : "text-muted-foreground")}>
                          {g.pending} pendiente{g.pending === 1 ? "" : "s"}
                          {g.overdue > 0 && `, ${g.overdue} vencida${g.overdue === 1 ? "" : "s"}`}
                        </span>
                      </div>
                      <ul className="divide-y divide-border border-t border-border overflow-x-auto">
                        {g.tasks.map((task) => {
                          const done = isDone(task);
                          const due = done ? null : dueLabel(task.due_date, task.is_overdue);
                          const completed = completionLabel(task) ?? reopenedLabel(task);
                          const sub = [
                            task.requested_by_name && `pedida por ${task.requested_by_name}`,
                            completed,
                            done && task.evidence_not_shared ? EVIDENCE_NOT_SHARED_MESSAGE : null,
                          ].filter(Boolean).join(" · ");
                          return (
                            <li key={task.startup_task_id} className="flex items-center gap-3 px-4 py-3">
                              <button type="button" onClick={() => navigate(taskHref(task))} className="flex-1 min-w-0 text-left min-h-11">
                                <span className={cn("block text-sm font-medium break-words", done ? "text-muted-foreground line-through" : "text-foreground")}>
                                  {task.title}
                                </span>
                                {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
                              </button>
                              <span className="text-xs text-muted-foreground shrink-0">{CRITICALITY_LABELS[task.criticality]}</span>
                              {due && (
                                <span className={cn("text-xs font-medium shrink-0 tabular-nums", task.is_overdue ? "text-destructive-dark" : "text-muted-foreground")}>
                                  {due}
                                </span>
                              )}
                              {done && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="shrink-0"
                                  disabled={reopening}
                                  aria-label={`Reabrir ${task.title}`}
                                  onClick={async () => {
                                    // Se refresca siempre: si el servidor dice 409 (ya no estaba cumplida), la lista queda al día.
                                    await reopenTask(task.company_id, task.startup_task_id);
                                    refresh();
                                  }}
                                >
                                  <RotateCcw size={13} strokeWidth={1.5} className="mr-1.5" aria-hidden="true" /> Reabrir
                                </Button>
                              )}
                              {task.requested_by_user_id && (
                                <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Editar ${task.title}`} onClick={() => setEditing(task)}>
                                  <Pencil size={13} strokeWidth={1.5} />
                                </Button>
                              )}
                              {task.requested_by_user_id && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive-dark"
                                  aria-label={`Cancelar tarea ${task.title}`}
                                  onClick={() => setCanceling(task)}
                                >
                                  <Trash2 size={13} strokeWidth={1.5} />
                                </Button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <AddRoadmapTaskDialog
        open={creating}
        onOpenChange={setCreating}
        title="Pedir una tarea"
        description="Elige a qué startups se la pides. La ven en su Roadmap con el nombre de tu fondo y les avisamos por correo."
        companies={companies}
        onSaved={refresh}
      />

      {editing && (
        <AddRoadmapTaskDialog
          key={editing.startup_task_id}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          title={`Editar "${editing.title}"`}
          description="Cualquier miembro de tu fondo puede editar o cancelar esta tarea. Solo se cambia lo que modifiques aquí."
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
          task={{
            task_id: editing.task_id,
            title: editing.title,
            description: editing.description,
            criticality: editing.criticality,
            requires_doc: editing.requires_doc,
            requires_report: editing.requires_report,
            due_date: editing.due_date,
          }}
        />
      )}

      <ConfirmationDialog
        open={!!canceling}
        onOpenChange={(o) => !o && setCanceling(null)}
        title="Cancelar tarea"
        description={
          <>
            Se cancela <strong>{canceling?.title}</strong> para {canceling?.company_name ?? "esa startup"} y deja de verse para las
            dos partes. Si le pediste la misma tarea a otras startups, a ellas no les afecta. El historial se conserva.
          </>
        }
        confirmLabel="Cancelar tarea"
        variant="destructive"
        busy={cancelingSubmit}
        onConfirm={async () => {
          if (!canceling) return;
          const ok = await deleteTask(canceling.company_id, canceling.startup_task_id);
          if (ok) {
            setCanceling(null);
            refresh();
          }
        }}
      />
    </AppLayout>
  );
}
