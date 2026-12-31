import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useMemo, useRef, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import {
  Badge,
  Button,
  Card,
  CardRow,
  CardRows,
  Checkbox,
  IconButton,
  SelectField,
  Switch,
  TextAreaField,
  TextField,
} from "@/components/ds";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { FormDialog } from "@/components/FormDialog";
import { cn } from "@/lib/utils";
import styles from "./FundMetricRequirements.module.css";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMetricRequirements, useMetricRequirementMutations } from "@/hooks/useMetricRequirements";
import { useMetricRequirementCoverage } from "@/hooks/useMetricRequirementCoverage";
import { useSegments, useSegmentMutations } from "@/hooks/useSegments";
import {
  VALUE_TYPE_LABELS,
  PERIODICITY_LABELS,
  requirementUnitLabel,
  formatRequirementTarget,
  joinRequirementParts,
  normalizeCurrencyCode,
  isValidCurrencyCode,
  coverageSummary,
  STANDARD_KEY_LABELS,
  TARGET_OPERATOR_LABELS,
  type MetricRequirement,
  type MetricValueType,
  type MetricPeriodicity,
  type MetricRequirementCoverage,
  type MetricClass,
  type TargetOperator,
} from "@/lib/metricRequirements";
import { SlidersHorizontal, Plus, MoreVertical, Pencil, Trash2, Building2 } from "lucide-react";
import { LoadingState } from "@/components/LoadingState";

function currentPeriodString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

type Draft = {
  requirement_id?: string;
  name: string;
  description: string;
  why_it_matters: string;
  unit: string;
  value_type: MetricValueType | ""; // "" = sin elegir (INV-40: no hay tipo por defecto al crear)
  // Lo guardado al abrir para editar: si el tipo no cambia, la unidad guardada se conserva.
  original?: { unit: string | null; value_type: MetricValueType };
  periodicity: MetricPeriodicity;
  metric_class: MetricClass;
  standard_key: string;
  target_value: string; // string en el form, se parsea a number al guardar
  target_operator: TargetOperator;
};
function emptyDraft(): Draft {
  return {
    name: "",
    description: "",
    why_it_matters: "",
    unit: "",
    value_type: "",
    periodicity: "monthly",
    metric_class: "custom",
    standard_key: "",
    target_value: "",
    target_operator: "gte",
  };
}
function draftFromRequirement(r: MetricRequirement): Draft {
  return {
    requirement_id: r.requirement_id,
    name: r.name,
    description: r.description ?? "",
    why_it_matters: r.why_it_matters ?? "",
    unit: r.unit ?? "",
    value_type: r.value_type,
    original: { unit: r.unit, value_type: r.value_type },
    periodicity: r.periodicity,
    metric_class: r.metric_class ?? "custom",
    standard_key: r.standard_key ?? "",
    target_value: r.target_value !== null && r.target_value !== undefined ? String(r.target_value) : "",
    target_operator: r.target_operator ?? "gte",
  };
}

export default function FundMetricRequirements() {
  const { user, loading, isOrgViewer, fund_id, portfolio_company_ids, portfolio_company_names, email } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (!isOrgViewer) return <WrongRoleScreen area="fund" />;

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
        <div className="page-container">
          <NoMembershipBanner role="investor" onOpen={() => setReopen(true)} />
          <EmptyState
            icon={SlidersHorizontal}
            title="No hay nada para configurar todavía."
            description="Vas a poder pedirle métricas a tus startups apenas te unas a un fondo."
          />
        </div>
      </AppLayout>
    );
  }

  const companies = portfolio_company_ids.map((id, i) => ({ id, name: portfolio_company_names[i] ?? "Sin dato" }));
  return <FundMetricRequirementsContent companies={companies} />;
}

function FundMetricRequirementsContent({ companies }: { companies: { id: string; name: string }[] }) {
  // Sub-tabs reales (el menú del fondo tiene un solo ítem "Requisitos"; Segmentos vive en ?tab=segments)
  // en vez de las dos secciones apiladas en una sola
  // página — con muchos requisitos o segmentos, la página larga sin
  // buscador dejaba de ser usable.
  const [searchParams] = useSearchParams();
  const tab: "metrics" | "segments" = searchParams.get("tab") === "segments" ? "segments" : "metrics";
  const [metricSearch, setMetricSearch] = useState("");
  const [segmentSearch, setSegmentSearch] = useState("");

  const { requirements, loading, isError: reqFailed, errorStatus: reqStatus, retry: retryReq } = useMetricRequirements();
  const { coverage } = useMetricRequirementCoverage();
  const { upsertRequirement, setMandatory, deleteRequirement, saving } = useMetricRequirementMutations();
  const { segments, loading: segmentsLoading, isError: segmentsFailed, errorStatus: segmentsStatus, retry: retrySegments } = useSegments();
  useUnauthorizedRedirect(segmentsStatus ?? null);
  const { upsertSegment, deleteSegment, saving: savingSegment } = useSegmentMutations();

  const coverageById = useMemo(() => {
    const map = new Map<string, MetricRequirementCoverage>();
    for (const c of coverage) map.set(c.requirement_id, c);
    return map;
  }, [coverage]);
  const filteredRequirements = useMemo(
    () => requirements.filter((r) => r.name.toLowerCase().includes(metricSearch.trim().toLowerCase())),
    [requirements, metricSearch]
  );
  const filteredSegments = useMemo(
    () => segments.filter((s) => s.name.toLowerCase().includes(segmentSearch.trim().toLowerCase())),
    [segments, segmentSearch]
  );

  const [editing, setEditing] = useState<Draft | null>(null);
  const [mandatoryTarget, setMandatoryTarget] = useState<MetricRequirement | null>(null);
  const [mandatoryTargetIds, setMandatoryTargetIds] = useState<string[]>([]);
  const [effectiveFrom, setEffectiveFrom] = useState(currentPeriodString());
  const [unmarking, setUnmarking] = useState<MetricRequirement | null>(null);
  const [deleting, setDeleting] = useState<MetricRequirement | null>(null);

  const [editingSegment, setEditingSegment] = useState<{ segment_id?: string; name: string; company_ids: string[] } | null>(null);
  const [deletingSegment, setDeletingSegment] = useState<{ segment_id: string; name: string } | null>(null);

  const openCreateSegment = () => setEditingSegment({ name: "", company_ids: [] });
  const openEditSegment = (s: { segment_id: string; name: string; company_ids: string[] }) =>
    setEditingSegment({ segment_id: s.segment_id, name: s.name, company_ids: s.company_ids });

  const saveSegment = async () => {
    if (!editingSegment || !editingSegment.name.trim()) return;
    const ok = await upsertSegment({
      segment_id: editingSegment.segment_id,
      name: editingSegment.name.trim(),
      company_ids: editingSegment.company_ids,
    });
    if (ok) setEditingSegment(null);
  };

  const confirmDeleteSegment = async () => {
    if (!deletingSegment) return;
    const ok = await deleteSegment(deletingSegment.segment_id);
    if (ok) setDeletingSegment(null);
  };

  const openCreate = () => setEditing(emptyDraft());
  const openEdit = (r: MetricRequirement) => setEditing(draftFromRequirement(r));

  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; value_type?: string; unit?: string }>({});
  // Un ref por campo que puede fallar al guardar: el foco va al primero con error.
  const standardKeyRef = useRef<HTMLSelectElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const valueTypeRef = useRef<HTMLSelectElement>(null);
  const unitRef = useRef<HTMLInputElement>(null);
  const clearErrors = () => {
    setFormError(null);
    setFieldErrors({});
  };
  const changeDraft = (patch: Partial<Draft>) => {
    setEditing((d) => (d ? { ...d, ...patch } : d));
    clearErrors();
  };
  const closeEditing = () => {
    setEditing(null);
    clearErrors();
  };

  const save = async () => {
    if (!editing) return;
    clearErrors();
    if (editing.metric_class === "standard" && !editing.standard_key) {
      setFormError("Elige cuál métrica estándar es.");
      standardKeyRef.current?.focus();
      return;
    }
    if (!editing.name.trim()) {
      setFieldErrors({ name: "Escribe el nombre del requisito." });
      setFormError("Escribe el nombre del requisito.");
      nameRef.current?.focus();
      return;
    }
    const valueType = editing.value_type;
    if (!valueType) {
      setFieldErrors({ value_type: "Elige el tipo de valor." });
      setFormError("Elige el tipo de valor.");
      valueTypeRef.current?.focus();
      return;
    }
    // Unidad según el tipo. Editar sin cambiar el tipo conserva lo guardado salvo en los campos que el fondo puede tocar.
    const typeChanged = !editing.original || editing.original.value_type !== valueType;
    const typed = editing.unit.trim();
    let unit: string | null;
    if (valueType === "text") {
      unit = typeChanged ? null : editing.original?.unit ?? null;
    } else if (valueType === "percentage") {
      unit = typeChanged ? "%" : editing.original?.unit ?? "%";
    } else if (valueType === "money") {
      const untouched = !typeChanged && typed === (editing.original?.unit ?? "").trim();
      if (untouched) {
        unit = editing.original?.unit ?? null;
      } else {
        const currency = normalizeCurrencyCode(typed);
        if (currency && !isValidCurrencyCode(currency)) {
          setFieldErrors({ unit: "Usa el código de 3 letras, como USD o EUR." });
          setFormError("Usa el código de 3 letras, como USD o EUR.");
          unitRef.current?.focus();
          return;
        }
        unit = currency || null;
      }
    } else {
      unit = typed || null;
    }
    const target_value = valueType === "text" ? null : editing.target_value.trim() ? Number(editing.target_value) : null;
    const id = await upsertRequirement({
      requirement_id: editing.requirement_id,
      name: editing.name.trim(),
      // null explícito al vaciar: así la intención de borrar viaja en el JSON y no depende de una clave ausente.
      description: editing.description.trim() || null,
      why_it_matters: editing.why_it_matters.trim() || null,
      unit,
      value_type: valueType,
      periodicity: editing.periodicity,
      metric_class: editing.metric_class,
      standard_key: editing.metric_class === "standard" ? editing.standard_key : undefined,
      target_value,
      target_operator: typeof target_value === "number" ? editing.target_operator : undefined,
    }, { onError: setFormError });
    if (id) closeEditing();
  };

  const openMandatoryDialog = (r: MetricRequirement) => {
    setMandatoryTargetIds(r.target_startup_ids ?? []);
    setEffectiveFrom(r.effective_from ?? currentPeriodString());
    setMandatoryTarget(r);
  };

  const confirmMandatory = async () => {
    if (!mandatoryTarget) return;
    const ok = await setMandatory({
      requirement_id: mandatoryTarget.requirement_id,
      mandatory: true,
      target_startup_ids: mandatoryTargetIds.length > 0 ? mandatoryTargetIds : undefined,
      effective_from: effectiveFrom,
    });
    if (ok) setMandatoryTarget(null);
  };

  const confirmUnmark = async () => {
    if (!unmarking) return;
    const ok = await setMandatory({ requirement_id: unmarking.requirement_id, mandatory: false });
    if (ok) setUnmarking(null);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const ok = await deleteRequirement(deleting.requirement_id);
    if (ok) setDeleting(null);
  };

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          title={tab === "segments" ? "Segmentos" : "Requisitos"}
          subtitle={tab === "segments" ? "Grupos de startups para filtrar en el resto de la app" : "Lo que le pides a las startups de tu portfolio"}
        />

        {tab === "metrics" && (
        <Card>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-md font-medium text-text-secondary">Métricas</h2>
          {/* Sin requisitos el vacío de abajo ya ofrece "Crear un requisito": no se repite aquí. */}
          {requirements.length > 0 && (
            <Button variant="primary" onClick={openCreate} icon={<Plus aria-hidden="true" />}>
              Nuevo requisito
            </Button>
          )}
        </div>
        {requirements.length > 0 && (
          <DataTableToolbar search={metricSearch} onSearchChange={setMetricSearch} searchPlaceholder="Buscar requisito…" />
        )}

        {loading ? (
          <div className="border border-border rounded-btn divide-y divide-border animate-pulse" role="status" aria-label="Cargando…">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 bg-surface-sidebar" />
            ))}
          </div>
        ) : reqFailed ? (
          <LoadError what="los requisitos" status={reqStatus} onRetry={retryReq} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." bordered={false} />
        ) : requirements.length === 0 ? (
          <EmptyState
            icon={SlidersHorizontal}
            title="Todavía no le has pedido nada a tu portfolio."
            description="Un requisito es una métrica que le pides a tus startups, con su unidad y periodicidad. Aquí verás cuáles pediste y cuántas están al día. Cada startup decide cómo la calcula con sus propios datos."
            action={{ label: "Crear un requisito", onClick: openCreate }}
            bordered={false}
          />
        ) : filteredRequirements.length === 0 ? (
          <EmptyState icon={SlidersHorizontal} title="Ningún requisito coincide con la búsqueda." description="Prueba con otro nombre o borra la búsqueda para ver todos." />
        ) : (
          <CardRows>
            {filteredRequirements.map((r) => {
              const cov = coverageById.get(r.requirement_id);
              const target = cov?.target_count ?? companies.length;
              return (
                <CardRow key={r.requirement_id} className="flex-col sm:flex-row gap-4 !items-stretch sm:!items-center">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-medium min-w-0 break-words">{r.name}</span>
                        {r.metric_class === "standard" && (
                          <Badge variant="neutral">
                            Estándar{r.standard_key ? ` · ${STANDARD_KEY_LABELS[r.standard_key] ?? r.standard_key}` : ""}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-text-secondary mt-1">
                        {joinRequirementParts([
                          requirementUnitLabel(r.unit, r.value_type),
                          PERIODICITY_LABELS[r.periodicity],
                          r.mandatory && (cov ? coverageSummary(cov.ok_count, target, companies.length) : "Cobertura sin dato"),
                          r.target_value !== null && r.target_value !== undefined && r.target_operator &&
                            `Meta: ${TARGET_OPERATOR_LABELS[r.target_operator]} ${formatRequirementTarget(r.target_value, r)}`,
                          r.description,
                        ])}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4 shrink-0 sm:pl-4">
                    <Switch
                      label="Obligatorio"
                      hint={r.mandatory ? "La startup tiene que cargarlo en cada período." : "La startup puede dejarlo vacío."}
                      disabled={saving}
                      checked={r.mandatory}
                      onCheckedChange={(checked) => (checked ? openMandatoryDialog(r) : setUnmarking(r))}
                    />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <IconButton
                          variant="ghost"
                          // Centrado con el interruptor (no con su ayuda); con puntero grueso el campo suma área táctil arriba.
                          className="shrink-0 -mt-2 [@media(pointer:coarse)]:mt-1"
                          label={`Más acciones para ${r.name}`}
                          icon={<MoreVertical aria-hidden="true" />}
                        />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEdit(r)}>
                          <Pencil className={cn(styles.menuIcon, "mr-2")} aria-hidden /> Editar
                        </DropdownMenuItem>
                        {r.mandatory && (
                          <DropdownMenuItem onClick={() => openMandatoryDialog(r)}>
                            <SlidersHorizontal className={cn(styles.menuIcon, "mr-2")} aria-hidden /> Cambiar alcance
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => setDeleting(r)} className="text-danger focus:text-danger">
                          <Trash2 className={cn(styles.menuIcon, "mr-2")} aria-hidden /> Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardRow>
              );
            })}
          </CardRows>
        )}
        </Card>
        )}

        {tab === "segments" && (
        <Card>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-md font-medium text-text-secondary">Segmentos</h2>
            <p className="text-base text-text-secondary mt-1">Agrupa startups para comparar y filtrar por grupo en Portfolio, Reporting, Data Room y Tareas, por ejemplo "SaaS" o "Batch 2025".</p>
          </div>
          {segments.length > 0 && (
            <Button variant="primary" onClick={openCreateSegment} icon={<Plus aria-hidden="true" />}>
              Nuevo segmento
            </Button>
          )}
        </div>
        {segments.length > 0 && (
          <DataTableToolbar search={segmentSearch} onSearchChange={setSegmentSearch} searchPlaceholder="Buscar segmento…" />
        )}

        {segmentsLoading ? null : segmentsFailed ? (
          <LoadError what="los segmentos" status={segmentsStatus} onRetry={retrySegments} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." bordered={false} />
        ) : segments.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Todavía no has armado ningún segmento."
            description="Un segmento es un grupo de startups, por ejemplo por vertical o por batch. Aquí verás los que crees y podrás usarlos como filtro en Portfolio y Reporting."
            action={{ label: "Crear un segmento", onClick: openCreateSegment }}
            bordered={false}
          />
        ) : filteredSegments.length === 0 ? (
          <EmptyState icon={Building2} title="Ningún segmento coincide con la búsqueda." description="Prueba con otro nombre o borra la búsqueda para ver todos." />
        ) : (
          <CardRows>
            {filteredSegments.map((s) => (
              <CardRow key={s.segment_id}>
                <div className="min-w-0 flex-1">
                  <span className="text-base font-medium truncate">{s.name}</span>
                  <p className="text-xs text-text-secondary mt-1">
                    {s.company_ids.length} startup{s.company_ids.length === 1 ? "" : "s"}
                    {s.created_by_name ? ` · creado por ${s.created_by_name}` : ""}
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton variant="ghost" label={`Más acciones para ${s.name}`} icon={<MoreVertical aria-hidden="true" />} />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => openEditSegment(s)}>
                      <Pencil size={14} strokeWidth={1.5} className="mr-2" /> Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setDeletingSegment({ segment_id: s.segment_id, name: s.name })}
                      className="text-danger focus:text-danger"
                    >
                      <Trash2 size={14} strokeWidth={1.5} className="mr-2" /> Eliminar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardRow>
            ))}
          </CardRows>
        )}
        </Card>
        )}
      </div>

      {/* Crear / editar segmento */}
      <FormDialog
        open={!!editingSegment}
        onOpenChange={(o) => !o && setEditingSegment(null)}
        title={editingSegment?.segment_id ? "Editar segmento" : "Nuevo segmento"}
        description="Agrupa startups de tu portfolio para poder filtrarlas juntas después."
        onSubmit={saveSegment}
        submitLabel={editingSegment?.segment_id ? "Guardar segmento" : "Crear segmento"}
        busy={savingSegment}
        size="xwide"
      >
        {editingSegment && (
          <>
            <TextField
              autoFocus
              label="Nombre"
              value={editingSegment.name}
              onChange={(e) => setEditingSegment({ ...editingSegment, name: e.target.value })}
              placeholder="Ej: SaaS Growth"
            />
            <fieldset className="space-y-2">
              <legend className="text-base font-medium text-text-secondary mb-2">Startups en este segmento</legend>
              {companies.length === 0 ? (
                <p className="text-base text-text-secondary">Todavía no tienes startups conectadas. Conéctalas desde Conexiones para agregarlas a un segmento.</p>
              ) : (
                <div className={`${styles.optionColumns} border border-border rounded-btn p-3`}>
                  {companies.map((c) => (
                    <Checkbox
                      key={c.id}
                      label={c.name}
                      checked={editingSegment.company_ids.includes(c.id)}
                      onCheckedChange={() =>
                        setEditingSegment({
                          ...editingSegment,
                          company_ids: editingSegment.company_ids.includes(c.id)
                            ? editingSegment.company_ids.filter((x) => x !== c.id)
                            : [...editingSegment.company_ids, c.id],
                        })
                      }
                    />
                  ))}
                </div>
              )}
            </fieldset>
          </>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={!!deletingSegment}
        onOpenChange={(o) => !o && setDeletingSegment(null)}
        title={`¿Eliminar el segmento "${deletingSegment?.name ?? ""}"?`}
        description="Deja de estar disponible como filtro. Las startups del grupo no se ven afectadas."
        confirmLabel="Eliminar segmento"
        variant="destructive"
        onConfirm={confirmDeleteSegment}
        busy={savingSegment}
      />

      {/* Crear / editar definición — nunca pide fórmula, el fondo no calcula */}
      <FormDialog
        open={!!editing}
        onOpenChange={(o) => !o && closeEditing()}
        title={editing?.requirement_id ? "Editar requisito" : "Nuevo requisito"}
        description="Define qué necesitas medir. Cada startup decide cómo lo calcula con sus propios datos. Tú solo vas a ver el valor final."
        onSubmit={save}
        submitLabel={editing?.requirement_id ? "Guardar requisito" : "Crear requisito"}
        busy={saving}
        size="xwide"
        error={formError}
      >
        {editing && (
          <>
            <SelectField
              label="Tipo de métrica"
              hint={
                editing.metric_class === "standard"
                  ? "Comparable entre todas tus startups, como ARR o Burn."
                  : "Un KPI que define cada startup, sin comparar entre ellas."
              }
              value={editing.metric_class}
              onChange={(e) => changeDraft({ metric_class: e.target.value as MetricClass })}
            >
              <option value="custom">Propia de cada startup</option>
              <option value="standard">Comparable entre startups</option>
            </SelectField>
            {editing.metric_class === "standard" && (
              <SelectField
                label="Cuál métrica estándar es"
                ref={standardKeyRef}
                value={editing.standard_key}
                onChange={(e) => changeDraft({ standard_key: e.target.value })}
              >
                <option value="" disabled>Elige una</option>
                {Object.entries(STANDARD_KEY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </SelectField>
            )}
            <TextField
              autoFocus
              ref={nameRef}
              label="Nombre"
              value={editing.name}
              error={fieldErrors.name}
              onChange={(e) => changeDraft({ name: e.target.value })}
              placeholder="Ej: Net Revenue Retention"
            />
            <TextAreaField
              label="Descripción"
              hint="Le sirve al founder para entender qué le pides, y al asistente para ayudarlo a construir el cálculo."
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="Qué es y cómo se espera que se mida"
              rows={2}
            />
            <TextAreaField
              label="Por qué importa"
              hint="Opcional"
              value={editing.why_it_matters}
              onChange={(e) => setEditing({ ...editing, why_it_matters: e.target.value })}
              rows={2}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SelectField
                label="Tipo de valor"
                ref={valueTypeRef}
                value={editing.value_type}
                error={fieldErrors.value_type}
                onChange={(e) => changeDraft({ value_type: e.target.value as MetricValueType, unit: "" })}
              >
                <option value="" disabled>Elige un tipo</option>
                {(Object.keys(VALUE_TYPE_LABELS) as MetricValueType[]).map((v) => (
                  <option key={v} value={v}>{VALUE_TYPE_LABELS[v]}</option>
                ))}
              </SelectField>
              {editing.value_type === "money" && (
                <TextField
                  label="Moneda"
                  ref={unitRef}
                  hint="Opcional"
                  value={editing.unit}
                  error={fieldErrors.unit}
                  onChange={(e) => changeDraft({ unit: e.target.value })}
                  placeholder="USD"
                />
              )}
              {editing.value_type === "count" && (
                <TextField
                  label="Unidad"
                  hint="Opcional"
                  value={editing.unit}
                  onChange={(e) => changeDraft({ unit: e.target.value })}
                  placeholder="clientes"
                />
              )}
              <SelectField
                label="Periodicidad"
                value={editing.periodicity}
                onChange={(e) => changeDraft({ periodicity: e.target.value as MetricPeriodicity })}
              >
                {(Object.keys(PERIODICITY_LABELS) as MetricPeriodicity[]).map((p) => (
                  <option key={p} value={p}>{PERIODICITY_LABELS[p]}</option>
                ))}
              </SelectField>
            </div>
            {editing.value_type !== "text" && (
            <fieldset className="space-y-2">
              <legend className="text-base font-medium text-text mb-2">Meta</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SelectField
                  label="Comparación"
                  value={editing.target_operator}
                  onChange={(e) => setEditing({ ...editing, target_operator: e.target.value as TargetOperator })}
                >
                  {(Object.keys(TARGET_OPERATOR_LABELS) as TargetOperator[]).map((op) => (
                    <option key={op} value={op}>{TARGET_OPERATOR_LABELS[op]}</option>
                  ))}
                </SelectField>
                <TextField
                  label="Valor de la meta"
                  type="number"
                  value={editing.target_value}
                  onChange={(e) => setEditing({ ...editing, target_value: e.target.value })}
                  placeholder="Ej: 100"
                />
              </div>
              <p className="text-xs text-text-secondary">Opcional: permite comparar cada startup contra tu objetivo, no solo contra el promedio del portfolio.</p>
            </fieldset>
            )}
          </>
        )}
      </FormDialog>

      {/* Marcar como obligatorio — a quién aplica y desde cuándo */}
      <FormDialog
        open={!!mandatoryTarget}
        onOpenChange={(o) => !o && setMandatoryTarget(null)}
        title={`Marcar "${mandatoryTarget?.name ?? ""}" como obligatorio`}
        description="Se va a exigir a las startups elegidas desde el período que indiques. Los períodos anteriores nunca cuentan como incumplimiento."
        onSubmit={confirmMandatory}
        submitLabel="Marcar como obligatorio"
        busy={saving}
        size="xwide"
      >
        <TextField
          label="Vigente desde"
          type="month"
          value={effectiveFrom}
          onChange={(e) => setEffectiveFrom(e.target.value)}
        />
        <fieldset className="space-y-2">
          <legend className="text-base font-medium text-text-secondary mb-2">Startups a las que aplica</legend>
          <p className="text-xs text-text-secondary">Sin seleccionar ninguna aplica a todas tus startups conectadas, incluidas las que se conecten después.</p>
          {companies.length === 0 ? (
            <p className="text-base text-text-secondary">Todavía no tienes startups conectadas. Conéctalas desde Conexiones para exigirles este requisito.</p>
          ) : (
            <div className={`${styles.optionColumns} border border-border rounded-btn p-3`}>
              {companies.map((c) => (
                <Checkbox
                  key={c.id}
                  label={c.name}
                  checked={mandatoryTargetIds.includes(c.id)}
                  onCheckedChange={() =>
                    setMandatoryTargetIds((prev) =>
                      prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                    )
                  }
                />
              ))}
            </div>
          )}
        </fieldset>
      </FormDialog>

      <ConfirmationDialog
        open={!!unmarking}
        onOpenChange={(o) => !o && setUnmarking(null)}
        title={`¿Dejar de exigir "${unmarking?.name ?? ""}"?`}
        description="Deja de ser obligatorio para tus startups y sale del dashboard comparativo. Las métricas que ya vincularon las startups no se tocan: siguen siendo suyas."
        confirmLabel="Dejar de exigir"
        onConfirm={confirmUnmark}
        busy={saving}
      />

      <ConfirmationDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`¿Eliminar "${deleting?.name ?? ""}"?`}
        description="Se elimina el requisito y se limpian los vínculos de las startups que lo habían vinculado; sus métricas propias no se tocan."
        confirmLabel="Eliminar requisito"
        variant="destructive"
        onConfirm={confirmDelete}
        busy={saving}
      />
    </AppLayout>
  );
}
