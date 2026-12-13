import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Map, Plus, Compass } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonSection } from "@/components/SkeletonSection";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { Button } from "@/components/ds";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useReadOnly } from "@/hooks/useReadOnly";
import { useStartup } from "@/hooks/useStartup";
import { useRoadmap } from "@/hooks/useRoadmap";
import { useDocuments } from "@/hooks/useDocuments";
import { useDocumentFolders } from "@/hooks/useDocumentFolders";
import { useDeleteStartupTask } from "@/hooks/useDeleteStartupTask";
import { type RoadmapTask, type RoadmapTaskStatus } from "@/lib/roadmap";
import { groupStartupTasks, isFundTask } from "@/lib/tasks";
import { StageBadge } from "@/components/StageBadge";
import { RoadmapTaskGroupSection } from "@/components/roadmap/RoadmapTaskList";
import { RoadmapTaskDetailSheet } from "@/components/roadmap/RoadmapTaskDetailSheet";
import { AddRoadmapTaskDialog } from "@/components/roadmap/AddRoadmapTaskDialog";
import { FolderPickerDialog } from "@/components/dataRoom/FolderPickerDialog";
import { LoadingState } from "@/components/LoadingState";

export default function Roadmap() {
  const navigate = useNavigate();
  // user.id NO es el id real del usuario (alias legacy a company_id, ver
  // AuthContext.tsx) — para "es mi propia tarea" hace falta user_id.
  const { role, user_id, company_id, loading: authLoading, user } = useAuth();
  const readOnly = useReadOnly();
  const { startup } = useStartup();
  const { tasks, readinessScore, readinessApplicable, loading: loadingRoadmap, error: roadmapError, errorStatus: roadmapStatus, retry: retryRoadmap, toggleStatus, reload } = useRoadmap(company_id);
  useUnauthorizedRedirect(roadmapStatus);
  const { createAndUpload, uploadFile } = useDocuments(company_id);
  const folders = useDocumentFolders(company_id);
  // Bug real encontrado en auditoría (2026-09-29): esto llamaba a
  // useRoadmapCatalogMutations().deleteTask, admin-only sobre el catálogo
  // global (DELETE_ROADMAP_TASK_URL) — un founder eliminando su propia tarea
  // daba 403 en producción. useDeleteStartupTask es el endpoint correcto
  // (DELETE_STARTUP_TASK_URL, ya usado por InvestorTasks.tsx del lado
  // inversor para el mismo tipo de acción).
  const { deleteTask } = useDeleteStartupTask();
  // Data Room ya no infiere sola en qué carpeta va un documento pedido por
  // una tarea de Roadmap (las carpetas no llevan vínculo a pilar en esta
  // versión) — se le pide al founder que elija (o cree) la carpeta a mano.
  const [pendingUpload, setPendingUpload] = useState<{ task: RoadmapTask; file: File } | null>(null);

  const [addingTask, setAddingTask] = useState(false);
  // Cumplir una tarea del fondo es definitivo (solo el fondo puede reabrirla): se confirma antes. Mientras
  // el servidor responde, el checkbox queda deshabilitado (sin doble envío) y el estado solo cambia con su respuesta.
  const [confirmComplete, setConfirmComplete] = useState<RoadmapTask | null>(null);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const runToggle = async (task: RoadmapTask, next: RoadmapTaskStatus) => {
    setBusyIds((prev) => new Set(prev).add(task.startup_task_id));
    try {
      await toggleStatus(task.startup_task_id, next);
    } finally {
      setBusyIds((prev) => {
        const n = new Set(prev);
        n.delete(task.startup_task_id);
        return n;
      });
    }
  };
  const handleToggle = (task: RoadmapTask, next: RoadmapTaskStatus) => {
    if (next === "done" && isFundTask(task)) setConfirmComplete(task);
    else void runToggle(task, next);
  };
  const groups = useMemo(() => groupStartupTasks(tasks), [tasks]);
  const canManageTask = (t: RoadmapTask) => !isFundTask(t) && t.scope !== "admin" && !!user_id && t.requested_by_user_id === user_id;
  // Editar/eliminar solo existe para tareas propias (requested_by_user_id
  // === el propio founder) — ver RoadmapTaskDetailSheet.tsx. Antes de esto
  // no había forma de corregir o sacar una tarea propia ya creada.
  const [editingTask, setEditingTask] = useState<RoadmapTask | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<RoadmapTask | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const handleDeleteTask = async () => {
    if (!confirmDeleteTask || !company_id) return;
    setDeletingTask(true);
    const ok = await deleteTask(company_id, confirmDeleteTask.startup_task_id);
    setDeletingTask(false);
    if (ok) {
      setConfirmDeleteTask(null);
      reload();
    }
  };

  // Deep-link desde el Action Center del Dashboard (?task=<startup_task_id>)
  // — mismo patrón single-use que ?report=/?doc= en InvestorCompany.tsx: se
  // consume una sola vez y se limpia de la URL. deepLinkTaskId (ref, capturado
  // en el primer render) sobrevive a esa limpieza para poder mostrar el
  // banner "Llegaste desde…" mientras esa misma tarea sigue abierta.
  // El detalle de una tarea es una tarea con URL (?task=<startup_task_id>): abrir hace push (Atrás lo cierra),
  // cerrar reemplaza la entrada; recargar o compartir el enlace lo reabre. deepLinkTaskId (ref, capturado en el
  // primer render) alimenta el banner "Llegaste desde…" mientras esa misma tarea sigue abierta.
  const [searchParams] = useSearchParams();
  const deepLinkTaskId = useRef(searchParams.get("task")).current;
  const [taskParam, setTaskParam] = useUrlState<string>("task", "");
  const openTask = useMemo(
    () => (taskParam ? (tasks.find((t) => t.startup_task_id === taskParam) ?? null) : null),
    [taskParam, tasks],
  );
  const setOpenTask = (t: RoadmapTask | null) => setTaskParam(t?.startup_task_id ?? "", t ? undefined : { replace: true });
  // Regla 9: una tarea que no existe (enlace viejo o tarea borrada) se avisa y se limpia de la URL.
  useEffect(() => {
    if (!taskParam || loadingRoadmap || roadmapError) return;
    if (!tasks.some((t) => t.startup_task_id === taskParam)) {
      toast.info("No encontramos esa tarea. Puede que se haya eliminado.");
      setTaskParam("", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskParam, tasks, loadingRoadmap, roadmapError]);

  const handleUpload = async (task: RoadmapTask, file: File) => {
    if (task.document_id) {
      const ok = await uploadFile(task.document_id, file);
      if (ok) reload();
      return;
    }
    // Documento nuevo: hace falta elegir en qué carpeta va (ver comentario
    // de pendingUpload más arriba).
    setPendingUpload({ task, file });
  };

  const confirmPendingUpload = async (folderId: string | null) => {
    if (!pendingUpload || !folderId) return;
    const ok = await createAndUpload(folderId, pendingUpload.task.title, pendingUpload.file, pendingUpload.task.task_id, true);
    if (ok) {
      setPendingUpload(null);
      reload();
    }
  };

  // Bug real (auditado 2026-09-21): esta pantalla no tenía ningún guard de
  // rol — investor/admin caían acá con company_id null y useRoadmap se
  // quedaba en enabled:false para siempre (0% readiness, cero pilares, sin
  // mensaje). Mismo criterio que Reporting.tsx/DataRoom.tsx.
  //
  // Segundo bug real, encontrado en vivo (2026-09-29): faltaba esperar a
  // `authLoading` antes de evaluar el rol — `role` arranca en `null` mientras
  // useAuth() resuelve la sesión, así que en una recarga completa
  // `role !== "user"` daba true por un instante y mandaba a /admin, que a su
  // vez rebota a /dashboard (mismo guard ahí) — un founder recargando
  // /roadmap terminaba en Dashboard sin ningún error visible. Mismo bug
  // pendiente de verificar en Dashboard.tsx y el resto de las pantallas de
  // founder (Metrics/GrowthTrackerSheets/Reporting/DataRoom comparten el
  // mismo patrón de guard).
  if (authLoading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader
          size="compact"
          title="Roadmap"
          subtitle={
            <>
              <span className="block">Las tareas que te preparan para tu próxima ronda.</span>
              <span className="mt-2 inline-flex flex-wrap items-center gap-2">
              <StageBadge stage={startup?.stage} />
              {/* Readiness solo cuando el servidor dice que aplica (la empresa tiene tareas del catálogo de CloudValley). */}
              {readinessApplicable !== false && tasks.length > 0 && <span>Readiness {readinessScore}/100</span>}
              </span>
            </>
          }
          action={
            // Sin tareas el vacío de abajo ya ofrece "Agregar tarea propia": la cabecera no lo repite.
            tasks.length > 0 ? (
              <Button icon={<Plus aria-hidden="true" />} onClick={() => setAddingTask(true)} {...readOnly.writeProps}>
                Agregar tarea propia
              </Button>
            ) : undefined
          }
        />

        {deepLinkTaskId && openTask?.startup_task_id === deepLinkTaskId && (
          <div className="mb-6 flex items-center gap-2 text-base text-text-secondary" aria-live="polite">
            <Compass size={16} strokeWidth={1.5} aria-hidden="true" />
            Llegaste desde el Dashboard.
          </div>
        )}

        {loadingRoadmap ? (
          <SkeletonSection rows={4} columns={2} />
        ) : roadmapError ? (
          roadmapStatus === 401 ? null : <LoadError what="tu roadmap" status={roadmapStatus} onRetry={() => retryRoadmap()} />
        ) : tasks.length === 0 ? (
          // En solo lectura no hay botón: se explica quién puede destrabarlo (ADR-0024).
          <EmptyState
            icon={Map}
            title="Todavía no te han pedido tareas."
            description={`Aquí verás las tareas que te pida un fondo, con su vencimiento, para saber qué preparar primero. ${
              readOnly.explanation ?? "Mientras tanto, puedes agregar una tarea propia."
            }`}
            action={readOnly.readOnly ? undefined : { label: "Agregar tarea propia", onClick: () => setAddingTask(true) }}
          />
        ) : (
          <div className="space-y-4">
            {groups.map((g) => (
              <RoadmapTaskGroupSection
                key={g.key}
                group={g}
                onAddTask={() => setAddingTask(true)}
                addBlockedReason={readOnly.explanation}
                onOpenTask={setOpenTask}
                onToggleStatus={handleToggle}
                onUpload={handleUpload}
                // La startup edita y elimina solo sus tareas propias: en las del fondo no hay lápiz ni tacho (D5).
                onEditTask={setEditingTask}
                onCancelTask={setConfirmDeleteTask}
                canManageTask={canManageTask}
                currentUserId={user_id}
                busyIds={busyIds}
              />
            ))}
          </div>
        )}
      </div>

      <RoadmapTaskDetailSheet
        task={openTask}
        onClose={() => setOpenTask(null)}
        ownTaskActions={
          openTask && canManageTask(openTask)
            ? {
                onEdit: () => {
                  setEditingTask(openTask);
                  setOpenTask(null);
                },
                onDelete: () => {
                  setConfirmDeleteTask(openTask);
                  setOpenTask(null);
                },
              }
            : undefined
        }
      />

      <AddRoadmapTaskDialog
        open={addingTask}
        onOpenChange={setAddingTask}
        title="Agregar tarea propia"
        description="Es una tarea tuya: no la ve ningún fondo."
        onSaved={reload}
        audience="startup"
      />

      {editingTask && (
        <AddRoadmapTaskDialog
          key={editingTask.startup_task_id}
          audience="startup"
          open={!!editingTask}
          onOpenChange={(o) => !o && setEditingTask(null)}
          title="Editar tarea propia"
          description="Es una tarea tuya: no la ve ningún fondo."
          task={{
            task_id: editingTask.task_id,
            title: editingTask.title,
            description: editingTask.description,
            criticality: editingTask.criticality,
            requires_doc: editingTask.requires_doc,
            requires_report: editingTask.requires_report,
            due_date: editingTask.due_date,
          }}
          onSaved={() => {
            setEditingTask(null);
            reload();
          }}
        />
      )}

      <ConfirmationDialog
        open={!!confirmComplete}
        onOpenChange={(o) => !o && setConfirmComplete(null)}
        title="Marcar como cumplida"
        description={
          confirmComplete
            ? `Marcas "${confirmComplete.title}" como cumplida y le avisamos a ${confirmComplete.fund_name ?? "el fondo"}. Es definitivo: solo el fondo puede volver a abrirla.`
            : ""
        }
        confirmLabel="Marcar como cumplida"
        onConfirm={async () => {
          const t = confirmComplete;
          setConfirmComplete(null);
          if (t) await runToggle(t, "done");
        }}
      />

      <ConfirmationDialog
        open={!!confirmDeleteTask}
        onOpenChange={(o) => !o && setConfirmDeleteTask(null)}
        title="Eliminar tarea"
        description={confirmDeleteTask ? `Se elimina "${confirmDeleteTask.title}" de tus tareas. No se puede deshacer.` : ""}
        confirmLabel="Eliminar tarea"
        variant="destructive"
        busy={deletingTask}
        onConfirm={handleDeleteTask}
      />

      {pendingUpload && (
        <FolderPickerDialog
          open={!!pendingUpload}
          onOpenChange={(o) => !o && setPendingUpload(null)}
          title="¿En qué carpeta va este documento?"
          description={`"${pendingUpload.task.title}" se sube al Data Room dentro de la carpeta que elijas.`}
          tree={folders.tree}
          confirmLabel="Subir aquí"
          onCreateFolder={folders.createFolder}
          onConfirm={confirmPendingUpload}
        />
      )}
    </AppLayout>
  );
}
