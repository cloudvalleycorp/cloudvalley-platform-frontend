import { validatePillarNumbers } from "@/lib/pillarValidation";
import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { assertOk, errorStatus } from "@/lib/loadError";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { SkeletonSection } from "@/components/SkeletonSection";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { Badge, Button, Checkbox, IconButton } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useRoadmapCatalog } from "@/hooks/useRoadmapCatalog";
import { useRoadmapCatalogMutations } from "@/hooks/useRoadmapCatalogMutations";
import {
  CRITICALITY_LABELS,
  type CatalogPillar,
  type CatalogTask,
  type Criticality,
} from "@/lib/roadmap";
import { API_BASE_URL } from "@/lib/apiConfig";
import { Plus, Pencil, Trash2, Map as MapIcon } from "lucide-react";
import { LoadingState } from "@/components/LoadingState";

const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;

type Company = { company_id: string; name: string };

function scopeLabel(item: { scope: string; target_startup_ids: string[] | null }): string {
  const base = item.scope === "admin" ? "Global" : item.scope === "startup" ? "Propia de startup" : "De un fondo";
  if (!item.target_startup_ids || item.target_startup_ids.length === 0) return base;
  return `${base} · ${item.target_startup_ids.length} startup${item.target_startup_ids.length === 1 ? "" : "s"}`;
}

type PillarDraft = { name: string; weight: string; order_index: string; targetIds: string[] };
function emptyPillarDraft(nextOrder: number): PillarDraft {
  return { name: "", weight: "10", order_index: String(nextOrder), targetIds: [] };
}

type TaskDraft = {
  pillar_id: string;
  title: string;
  description: string;
  why_it_matters: string;
  how_to_do_it: string;
  criticality: Criticality;
  requires_doc: boolean;
  requires_report: boolean;
  stage_required: string;
  order_index: string;
  targetIds: string[];
};
function emptyTaskDraft(pillarId: string, nextOrder: number): TaskDraft {
  return {
    pillar_id: pillarId,
    title: "",
    description: "",
    why_it_matters: "",
    how_to_do_it: "",
    criticality: "recommended",
    requires_doc: false,
    requires_report: false,
    stage_required: "",
    order_index: String(nextOrder),
    targetIds: [],
  };
}

function TargetStartupPicker({
  companies,
  loadFailed = false,
  loading = false,
  onRetry,
  value,
  onChange,
}: {
  companies: Company[];
  /** La lista de startups no cargó: no se puede elegir alcance, y "aplica a todas" no es una elección real. */
  loadFailed?: boolean;
  /** Todavía cargando: tampoco se puede guardar, por la misma razón que si falló. */
  loading?: boolean;
  onRetry?: () => void;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const toggle = (id: string) => {
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  };
  return (
    <div>
      <p className="text-xs text-text-secondary mb-2">
        Sin seleccionar ninguna = aplica a todas. Seleccionando algunas, solo aplica a esas.
      </p>
      <div className="border border-border rounded-btn divide-y divide-border">
        {loadFailed && (
          // El pie del diálogo ya anuncia el bloqueo con role="alert": aquí no se repite para que no se lea dos veces.
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-base text-danger">
            <span>No pudimos cargar las startups. Sin ellas no se puede elegir el alcance.</span>
            {onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Reintentar
              </Button>
            )}
          </div>
        )}
        {loading && !loadFailed && (
          <p role="status" className="px-3 py-2 text-base text-text-secondary">
            Cargando las startups…
          </p>
        )}
        {!loadFailed && !loading && companies.length === 0 && (
          <p className="px-3 py-2 text-base text-text-secondary">
            Todavía no hay startups para elegir. Aparecerán aquí cuando se creen; sin selección, aplica a todas.
          </p>
        )}
        {companies.map((c) => (
          <Checkbox key={c.company_id} className="px-3 py-3" label={c.name} checked={value.includes(c.company_id)} onCheckedChange={() => toggle(c.company_id)} />
        ))}
      </div>
    </div>
  );
}

/** Cuántas tareas tiene el pilar: el servidor solo lo desactiva, no desactiva sus tareas. */
function pillarTaskCountText(count: number): string {
  if (count === 0) return "Hoy no tiene tareas.";
  const tasks = count === 1 ? "Su única tarea no se borra y sigue" : `Sus ${count} tareas no se borran y siguen`;
  return `${tasks} en el Roadmap de las startups: para quitarla${count === 1 ? "" : "s"}, elimínala${count === 1 ? "" : "s"} ${count === 1 ? "desde la lista de tareas" : "una por una"}.`;
}

export default function AdminRoadmap() {
  const { isAdmin, loading } = useAuth();
  const { pillars, tasks, loading: loadingCatalog, error: catalogError, refetch: refetchCatalog, reload } = useRoadmapCatalog(isAdmin);
  useUnauthorizedRedirect(errorStatus(catalogError));
  const { upsertPillar, deletePillar, upsertTask, deleteTask } = useRoadmapCatalogMutations();

  const { data: companies = [], isError: companiesError, isLoading: companiesLoading, refetch: refetchCompanies } = useQuery({
    queryKey: ["admin-companies-for-roadmap"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      assertOk(res);
      const data = await res.json();
      return (data.companies ?? []) as Company[];
    },
    enabled: isAdmin,
  });

  // Sin la lista de startups, "ninguna seleccionada" se leería como "aplica a todas": no se guarda hasta tenerla.
  const scopeUnavailable = companiesLoading || companiesError;
  // Al editar, el alcance ya viene cargado del servidor y guardar no lo cambia: solo se bloquea al crear.
  const scopeBlocksSave = (editing: unknown) => scopeUnavailable && !editing;
  // El aviso del selector queda al final del formulario; esta línea junto a Guardar dice por qué está deshabilitado.
  const scopeNote = (editing: unknown): string | undefined => {
    if (editing || !scopeUnavailable) return undefined;
    // Una sola frase corta junto a Guardar; la explicación y Reintentar viven en el selector de startups.
    return "Guardar se habilita al cargar las startups.";
  };

  const [pillarFilter, setPillarFilter] = useUrlState<string>("pillar", "all", { replace: true });
  const filteredTasks = pillarFilter === "all" ? tasks : tasks.filter((t) => t.pillar_id === pillarFilter);
  const taskCountByPillar = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) map.set(t.pillar_id, (map.get(t.pillar_id) ?? 0) + 1);
    return map;
  }, [tasks]);

  const [pillarDialog, setPillarDialog] = useState<{ editing: CatalogPillar | null; draft: PillarDraft } | null>(null);
  const [deletingPillar, setDeletingPillar] = useState<CatalogPillar | null>(null);
  const [taskDialog, setTaskDialog] = useState<{ editing: CatalogTask | null; draft: TaskDraft } | null>(null);
  const [deletingTask, setDeletingTask] = useState<CatalogTask | null>(null);
  const [busy, setBusy] = useState(false);
  // Los errores de campo del pilar aparecen al intentar guardar y se corrigen en línea.
  const [pillarSubmitted, setPillarSubmitted] = useState(false);
  const pillarErrors = pillarDialog && pillarSubmitted ? validatePillarNumbers(pillarDialog.draft) : {};

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  const openNewPillar = () => {
    setPillarSubmitted(false);
    setPillarDialog({ editing: null, draft: emptyPillarDraft(pillars.length) });
  };
  const openEditPillar = (p: CatalogPillar) => {
    setPillarSubmitted(false);
    setPillarDialog({
      editing: p,
      draft: { name: p.name, weight: String(p.weight), order_index: String(p.order_index), targetIds: p.target_startup_ids ?? [] },
    });
  };

  const savePillar = async () => {
    if (!pillarDialog) return;
    const { editing, draft } = pillarDialog;
    if (!draft.name.trim()) {
      toast.error("El nombre es obligatorio");
      return;
    }
    setPillarSubmitted(true);
    const numberErrors = validatePillarNumbers(draft);
    if (numberErrors.weight || numberErrors.order_index) return;
    setBusy(true);
    const ok = await upsertPillar({
      pillar_id: editing?.id,
      name: draft.name.trim(),
      weight: Number(draft.weight),
      order_index: Number(draft.order_index),
      target_startup_ids: draft.targetIds.length > 0 ? draft.targetIds : undefined,
    });
    setBusy(false);
    if (ok) {
      setPillarDialog(null);
      reload();
    }
  };

  const confirmDeletePillar = async () => {
    if (!deletingPillar) return;
    setBusy(true);
    const ok = await deletePillar(deletingPillar.id);
    setBusy(false);
    if (ok) {
      setDeletingPillar(null);
      reload();
    }
  };

  const openNewTask = (pillarId: string) => {
    const count = taskCountByPillar.get(pillarId) ?? 0;
    setTaskDialog({ editing: null, draft: emptyTaskDraft(pillarId || pillars[0]?.id || "", count) });
  };
  const openEditTask = (t: CatalogTask) =>
    setTaskDialog({
      editing: t,
      draft: {
        pillar_id: t.pillar_id,
        title: t.title,
        description: t.description ?? "",
        why_it_matters: t.why_it_matters ?? "",
        how_to_do_it: t.how_to_do_it ?? "",
        criticality: t.criticality,
        requires_doc: t.requires_doc,
        requires_report: t.requires_report,
        stage_required: t.stage_required ?? "",
        order_index: String(t.order_index),
        targetIds: t.target_startup_ids ?? [],
      },
    });

  const saveTask = async () => {
    if (!taskDialog) return;
    const { editing, draft } = taskDialog;
    if (!draft.title.trim() || !draft.pillar_id) {
      toast.error("Título y pilar son obligatorios");
      return;
    }
    setBusy(true);
    const ok = await upsertTask({
      task_id: editing?.id,
      pillar_id: draft.pillar_id,
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      why_it_matters: draft.why_it_matters.trim() || undefined,
      how_to_do_it: draft.how_to_do_it.trim() || undefined,
      criticality: draft.criticality,
      requires_doc: draft.requires_doc,
      requires_report: draft.requires_report,
      stage_required: draft.stage_required.trim() || undefined,
      order_index: Number(draft.order_index) || 0,
      target_startup_ids: draft.targetIds.length > 0 ? draft.targetIds : undefined,
    });
    setBusy(false);
    if (ok) {
      setTaskDialog(null);
      reload();
    }
  };

  const confirmDeleteTask = async () => {
    if (!deletingTask) return;
    setBusy(true);
    const ok = await deleteTask(deletingTask.id);
    setBusy(false);
    if (ok) {
      setDeletingTask(null);
      reload();
    }
  };

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          title="Catálogo de tareas"
          subtitle="Pilares y tareas que se asignan a cada startup. Solo lo marcado como Global pesa en el readiness score."
        />

        {loadingCatalog ? (
          <SkeletonSection rows={4} columns={4} />
        ) : catalogError ? (
          <LoadError what="el catálogo de tareas" status={errorStatus(catalogError)} onRetry={() => void refetchCatalog()} forbiddenHint="Solo un admin puede verlo." />
        ) : (
          <>
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4 gap-2">
                <h2 className="text-base font-medium">Pilares</h2>
                <Button variant="secondary" size="sm" onClick={openNewPillar}>
                  <Plus aria-hidden="true" /> Nuevo pilar
                </Button>
              </div>
              <DataTable
                columns={[
                  { header: "Nombre", cell: (p: CatalogPillar) => <span className="font-medium">{p.name}</span> },
                  { header: "Peso", cell: (p: CatalogPillar) => p.weight },
                  { header: "Orden", cell: (p: CatalogPillar) => p.order_index },
                  { header: "Alcance", cell: (p: CatalogPillar) => <Badge>{scopeLabel(p)}</Badge> },
                  { header: "Tareas", cell: (p: CatalogPillar) => taskCountByPillar.get(p.id) ?? 0 },
                  {
                    header: "Acciones",
                    align: "right",
                    cell: (p: CatalogPillar) => (
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => openEditPillar(p)}>
                          <Pencil aria-hidden="true" /> Editar
                        </Button>
                        <IconButton
                          size="sm"
                          variant="danger"
                          onClick={() => setDeletingPillar(p)}
                          label={`Eliminar ${p.name}`}
                          icon={<Trash2 aria-hidden="true" />}
                        />
                      </div>
                    ),
                  },
                ]}
                rows={pillars}
                rowKey={(p) => p.id}
                emptyLabel={
                  <EmptyState
                    bordered={false}
                    icon={MapIcon}
                    title="No hay pilares todavía."
                    description="Aquí verás los pilares que agrupan las tareas de cada startup. Crea el primero para poder agregar tareas."
                    action={{ label: "Crear pilar", onClick: openNewPillar }}
                  />
                }
              />
            </div>

            <div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4 gap-2">
                <h2 className="text-base font-medium">Tareas</h2>
                <div className="flex items-center gap-2">
                  <Select value={pillarFilter} onValueChange={setPillarFilter}>
                    <SelectTrigger className="w-full sm:w-field-lg" aria-label="Filtrar tareas por pilar"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los pilares</SelectItem>
                      {pillars.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button variant="primary" size="sm" onClick={() => openNewTask(pillarFilter !== "all" ? pillarFilter : "")} disabled={pillars.length === 0}>
                    <Plus aria-hidden="true" /> Nueva tarea
                  </Button>
                </div>
              </div>
              <DataTable
                columns={[
                  { header: "Título", cell: (t: CatalogTask) => <span className="font-medium">{t.title}</span> },
                  {
                    header: "Pilar",
                    cell: (t: CatalogTask) => pillars.find((p) => p.id === t.pillar_id)?.name ?? "Sin dato",
                  },
                  { header: "Criticidad", cell: (t: CatalogTask) => CRITICALITY_LABELS[t.criticality] },
                  {
                    header: "Evidencia",
                    cell: (t: CatalogTask) => (
                      <span className="text-xs text-text-secondary">
                        {[t.requires_doc && "Documento", t.requires_report && "Reporte"].filter(Boolean).join(" o ") || "Sin dato"}
                      </span>
                    ),
                  },
                  { header: "Alcance", cell: (t: CatalogTask) => <Badge>{scopeLabel(t)}</Badge> },
                  {
                    header: "Acciones",
                    align: "right",
                    cell: (t: CatalogTask) => (
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => openEditTask(t)}>
                          <Pencil aria-hidden="true" /> Editar
                        </Button>
                        <IconButton
                          size="sm"
                          variant="danger"
                          onClick={() => setDeletingTask(t)}
                          label={`Eliminar ${t.title}`}
                          icon={<Trash2 aria-hidden="true" />}
                        />
                      </div>
                    ),
                  },
                ]}
                rows={filteredTasks}
                rowKey={(t) => t.id}
                emptyLabel={
                  tasks.length > 0 ? (
                    <EmptyState
                      bordered={false}
                      icon={MapIcon}
                      title="Ninguna tarea coincide con el filtro."
                      description="Este pilar todavía no tiene tareas. Quita el filtro para ver las demás."
                      action={{ label: "Quitar filtro", onClick: () => setPillarFilter("all") }}
                    />
                  ) : (
                    <EmptyState
                      bordered={false}
                      icon={MapIcon}
                      title="No hay tareas todavía."
                      description={
                        pillars.length > 0
                          ? "Aquí verás las tareas que se asignan a cada startup. Crea la primera dentro de un pilar."
                          : "Aquí verás las tareas que se asignan a cada startup. Podrás crearlas cuando exista al menos un pilar."
                      }
                      action={pillars.length > 0 ? { label: "Crear tarea", onClick: () => openNewTask(pillars[0].id) } : undefined}
                    />
                  )
                }
              />
            </div>
          </>
        )}
      </div>

      <FormDialog
        size="narrow"
        open={!!pillarDialog}
        onOpenChange={(o) => !o && setPillarDialog(null)}
        title={pillarDialog?.editing ? "Editar pilar" : "Nuevo pilar"}
        description="Define un pilar del catálogo global de tareas y a qué startups aplica."
        onSubmit={savePillar}
        submitLabel="Guardar"
        submitDisabled={scopeBlocksSave(pillarDialog?.editing)}
        error={scopeNote(pillarDialog?.editing)}
        busy={busy}
      >
        {pillarDialog && (
          <>
            <FormField label="Nombre" htmlFor="catalog-pillar-name">
              <Input
                id="catalog-pillar-name"
                value={pillarDialog.draft.name}
                onChange={(e) => setPillarDialog({ ...pillarDialog, draft: { ...pillarDialog.draft, name: e.target.value } })}
              />
            </FormField>
            <FormField
              label="Peso"
              htmlFor="catalog-pillar-weight"
              error={pillarErrors.weight}
              helpText={
                pillarDialog.draft.weight.trim() !== "" && Number(pillarDialog.draft.weight) === 0
                  ? "Con peso 0 el pilar queda fuera del readiness score."
                  : undefined
              }
            >
              <Input
                id="catalog-pillar-weight"
                type="number"
                min={0}
                aria-invalid={pillarErrors.weight ? true : undefined}
                aria-describedby={pillarErrors.weight ? "catalog-pillar-weight-error" : undefined}
                value={pillarDialog.draft.weight}
                onChange={(e) => setPillarDialog({ ...pillarDialog, draft: { ...pillarDialog.draft, weight: e.target.value } })}
              />
            </FormField>
            <FormField label="Orden" htmlFor="catalog-pillar-order" error={pillarErrors.order_index}>
              <Input
                id="catalog-pillar-order"
                type="number"
                min={0}
                step={1}
                aria-invalid={pillarErrors.order_index ? true : undefined}
                aria-describedby={pillarErrors.order_index ? "catalog-pillar-order-error" : undefined}
                value={pillarDialog.draft.order_index}
                onChange={(e) => setPillarDialog({ ...pillarDialog, draft: { ...pillarDialog.draft, order_index: e.target.value } })}
              />
            </FormField>
            <FormField label="Startups a las que aplica">
              <TargetStartupPicker
                companies={companies}
                loadFailed={companiesError}
                loading={companiesLoading}
                onRetry={() => void refetchCompanies()}
                value={pillarDialog.draft.targetIds}
                onChange={(ids) => setPillarDialog({ ...pillarDialog, draft: { ...pillarDialog.draft, targetIds: ids } })}
              />
            </FormField>
          </>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={!!deletingPillar}
        onOpenChange={(open) => !open && setDeletingPillar(null)}
        title="Eliminar pilar"
        description={
          <>
            Se quitará <strong>{deletingPillar?.name}</strong> del catálogo. {deletingPillar ? pillarTaskCountText(taskCountByPillar.get(deletingPillar.id) ?? 0) : ""}{" "}
            No hay forma de deshacerlo desde la plataforma.
          </>
        }
        confirmLabel="Eliminar pilar"
        variant="destructive"
        busy={busy}
        onConfirm={confirmDeletePillar}
      />

      <FormDialog
        size="regular"
        open={!!taskDialog}
        onOpenChange={(o) => !o && setTaskDialog(null)}
        title={taskDialog?.editing ? "Editar tarea" : "Nueva tarea"}
        description="Define una tarea del catálogo global, dentro de un pilar."
        onSubmit={saveTask}
        submitLabel="Guardar"
        submitDisabled={scopeBlocksSave(taskDialog?.editing)}
        error={scopeNote(taskDialog?.editing)}
        busy={busy}
      >
        {taskDialog && (
          <>
            <FormField label="Pilar" htmlFor="catalog-task-pillar">
              <Select
                value={taskDialog.draft.pillar_id}
                onValueChange={(v) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, pillar_id: v } })}
              >
                <SelectTrigger id="catalog-task-pillar"><SelectValue placeholder="Elige un pilar" /></SelectTrigger>
                <SelectContent>
                  {pillars.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Título" htmlFor="catalog-task-title">
              <Input
                id="catalog-task-title"
                value={taskDialog.draft.title}
                onChange={(e) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, title: e.target.value } })}
              />
            </FormField>
            <FormField label="Descripción" htmlFor="catalog-task-description">
              <Textarea
                id="catalog-task-description"
                rows={2}
                value={taskDialog.draft.description}
                onChange={(e) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, description: e.target.value } })}
              />
            </FormField>
            <FormField label="Por qué importa" htmlFor="catalog-task-why">
              <Textarea
                id="catalog-task-why"
                rows={2}
                value={taskDialog.draft.why_it_matters}
                onChange={(e) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, why_it_matters: e.target.value } })}
              />
            </FormField>
            <FormField label="Cómo hacerlo" htmlFor="catalog-task-how">
              <Textarea
                id="catalog-task-how"
                rows={2}
                value={taskDialog.draft.how_to_do_it}
                onChange={(e) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, how_to_do_it: e.target.value } })}
              />
            </FormField>
            <FormField label="Criticidad" htmlFor="catalog-task-criticality">
              <Select
                value={taskDialog.draft.criticality}
                onValueChange={(v: Criticality) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, criticality: v } })}
              >
                <SelectTrigger id="catalog-task-criticality"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(CRITICALITY_LABELS) as Criticality[]).map((c) => (
                    <SelectItem key={c} value={c}>{CRITICALITY_LABELS[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Etapa requerida (opcional, texto libre)" htmlFor="catalog-task-stage">
              <Input
                id="catalog-task-stage"
                value={taskDialog.draft.stage_required}
                onChange={(e) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, stage_required: e.target.value } })}
                placeholder="Ej: seed"
              />
            </FormField>
            <FormField label="Evidencia que la completa">
              <div className="space-y-3">
                <Checkbox
                  label="Requiere documento (Data Room)"
                  checked={taskDialog.draft.requires_doc}
                  onCheckedChange={(c) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, requires_doc: c === true } })}
                />
                <Checkbox
                  label="Requiere reporte compartido (Reporting)"
                  checked={taskDialog.draft.requires_report}
                  onCheckedChange={(c) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, requires_report: c === true } })}
                />
              </div>
            </FormField>
            <FormField label="Startups a las que aplica">
              <TargetStartupPicker
                companies={companies}
                loadFailed={companiesError}
                loading={companiesLoading}
                onRetry={() => void refetchCompanies()}
                value={taskDialog.draft.targetIds}
                onChange={(ids) => setTaskDialog({ ...taskDialog, draft: { ...taskDialog.draft, targetIds: ids } })}
              />
            </FormField>
          </>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={!!deletingTask}
        onOpenChange={(open) => !open && setDeletingTask(null)}
        title="Eliminar tarea"
        description={
          <>
            Se quitará <strong>{deletingTask?.title}</strong> del Roadmap de todas las startups a las que aplica, también de las que ya la
            completaron. No hay forma de deshacerlo desde la plataforma.
          </>
        }
        confirmLabel="Eliminar tarea"
        variant="destructive"
        busy={busy}
        onConfirm={confirmDeleteTask}
      />
    </AppLayout>
  );
}
