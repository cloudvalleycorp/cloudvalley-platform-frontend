import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { SkeletonSection } from "@/components/SkeletonSection";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { EmptyState } from "@/components/EmptyState";
import { ImportLogTable } from "@/components/financial/ImportLogTable";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Button, IconButton, Switch, TextField, type BadgeVariant } from "@/components/ds";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import { CompanyPlanPanel } from "@/components/admin/CompanyPlanPanel";
import { PLAN_LABELS, PLAN_STATE_LABELS, fetchAllCompanyPlans, formatPlanDate } from "@/lib/plans";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { handleGatewayError } from "@/lib/adminGateway";
import { errorStatus } from "@/lib/loadError";
import {
  ASSIGN_FINANCIAL_SOURCE_URL,
  LIST_FINANCIAL_SOURCES_URL,
  LIST_FINANCIAL_REPORT_STATUS_URL,
  LIST_FINANCIAL_IMPORT_LOG_URL,
  LIST_FINANCIAL_RECORDS_URL,
  LIST_FINANCIAL_METRICS_URL,
  UPDATE_FINANCIAL_RECORD_URL,
  DELETE_FINANCIAL_RECORD_URL,
  type ReportStatus,
  type ReportStatusEntry,
  type ImportLogEntry,
  type FinancialMetricDef,
  type FinancialRecordRow,
  type RowError,
} from "@/lib/financialData";
import { toast } from "sonner";
import { History, Building2, Pencil, Trash2, AlertTriangle } from "lucide-react";
import { API_BASE_URL } from "@/lib/apiConfig";
import { lastCompletePeriod, periodName } from "@/lib/variation";
import styles from "./AdminFinancialData.module.css";

const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;

type Company = { company_id: string; name: string; is_active: boolean };

// El plan efectivo y sus fuentes salen de `manage-plans` y se gestionan en "Gestionar plan". Las planillas con IA
// (premium) dejaron de ser un interruptor: `assign-source` ya no acepta `sheet` (responde 400 plan_managed_by_manage_plans).
// Acá queda solo la carga manual, que viene incluida en toda startup y el admin puede pausar.
type PlanFlag = "manual_form";
type PlanState = { manual_form: boolean };
const PLAN_OPTIONS: { id: PlanFlag; label: string; help: string; on: string; off: string }[] = [
  { id: "manual_form", label: "Carga manual (incluida)", help: "Incluida en todos los planes. Páusala solo si hace falta.", on: "activa", off: "pausada" },
];

// Revisado 2026-09-21 (Fase 5): antes texto de color plano — el estado
// "reportado" usaba text-foreground, indistinguible de una etiqueta neutra.
// Ahora siempre Badge, mismo criterio que StatusBadge en el resto de admin.
const STATUS_CONFIG: Record<ReportStatus, { label: string; variant: BadgeVariant }> = {
  reportado: { label: "Con datos", variant: "success" },
  pendiente: { label: "Sin cargar", variant: "neutral" },
  con_errores: { label: "Con errores", variant: "danger" },
};

/** "2026-11" -> "Datos de noviembre 2026". Un período vacío o mal formado no inventa un mes. */
function periodHeader(period: string): string {
  if (!/^\d{4}-\d{2}$/.test(period)) return "Datos del período";
  return `Datos de ${periodName(period)} ${period.slice(0, 4)}`;
}

export default function AdminFinancialData() {
  const { isAdmin, loading } = useAuth();
  const navigate = useNavigate();

  const [period, setPeriod] = useUrlState<string>("periodo", lastCompletePeriod(), { replace: true });
  const [companyFilter, setCompanyFilter] = useUrlState<string>("empresa", "all", { replace: true });
  const [statuses, setStatuses] = useState<Record<string, ReportStatusEntry>>({});
  const [loadingStatuses, setLoadingStatuses] = useState(true);
  const [statusesError, setStatusesError] = useState<{ status: number | null } | null>(null);
  const [plans, setPlans] = useState<Record<string, PlanState>>({});
  const [loadingSources, setLoadingSources] = useState(true);
  const [sourcesError, setSourcesError] = useState<number | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);

  const { data: companies = [], error: companiesError, refetch: refetchCompanies } = useQuery({
    queryKey: ["admin-companies"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar startups");
      const data = await res.json();
      return (data.companies ?? []) as Company[];
    },
    enabled: isAdmin,
  });

  const planQuery = useQuery({
    queryKey: ["admin-company-plans-all"],
    queryFn: fetchAllCompanyPlans,
    enabled: isAdmin,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const planByCompany = useMemo(() => new Map((planQuery.data?.items ?? []).map((p) => [p.company_id, p])), [planQuery.data]);
  const [managingPlan, setManagingPlan] = useState<Company | null>(null);

  const loadStatuses = async () => {
    setLoadingStatuses(true);
    try {
      const params = new URLSearchParams({ period });
      if (companyFilter !== "all") params.set("company_id", companyFilter);
      const res = await fetch(`${LIST_FINANCIAL_REPORT_STATUS_URL}?${params.toString()}`, { credentials: "include" });
      if (!res.ok) {
        // Un dato que no cargó no es "Sin cargar": se guarda el error y la tabla muestra "—".
        setStatuses({});
        setStatusesError({ status: res.status });
        return;
      }
      const data = await res.json();
      const list: ReportStatusEntry[] = Array.isArray(data?.statuses) ? data.statuses : [];
      setStatuses(Object.fromEntries(list.map((s) => [s.company_id, s])));
      setStatusesError(null);
    } catch {
      setStatuses({});
      setStatusesError({ status: null });
    } finally {
      setLoadingStatuses(false);
    }
  };

  // `silent` vuelve a leer el estado del servidor sin tapar la tabla con el cargando.
  const loadSources = async (silent = false) => {
    if (!silent) setLoadingSources(true);
    try {
      const res = await fetch(LIST_FINANCIAL_SOURCES_URL, { credentials: "include" });
      if (!res.ok) {
        if (!silent) setPlans({});
        setSourcesError(res.status);
        return;
      }
      const data = await res.json();
      const list: { company_id: string; manual_form_enabled?: boolean }[] = Array.isArray(data?.sources) ? data.sources : [];
      setPlans(Object.fromEntries(list.map((s) => [s.company_id, { manual_form: s.manual_form_enabled === true }])));
      setSourcesError(null);
    } catch {
      if (!silent) setPlans({});
      setSourcesError(0);
    } finally {
      setLoadingSources(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    loadStatuses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, period, companyFilter]);

  useEffect(() => {
    if (!isAdmin) return;
    loadSources();
  }, [isAdmin]);

  // assign-source con `set` toca solo la fuente indicada: apagar una nunca apaga la otra. El interruptor
  // se mueve al instante y vuelve atrás si el servidor no confirma; después se relee el estado real.
  const assignSource = async (company_id: string, source: PlanFlag, enable: boolean) => {
    const opt = PLAN_OPTIONS.find((o) => o.id === source)!;
    const before = plans[company_id];
    if (!before) return;
    const revert = () => setPlans((p) => ({ ...p, [company_id]: { ...(p[company_id] ?? before), [source]: before[source] } }));
    setPlans((p) => ({ ...p, [company_id]: { ...before, [source]: enable } }));
    setAssigningId(company_id);
    try {
      const res = await fetch(ASSIGN_FINANCIAL_SOURCE_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id, set: { [source]: enable } }),
      });
      if (!res.ok) {
        revert();
        const body = await res.json().catch(() => ({}));
        const detail = typeof body?.message === "string" ? body.message : res.status === 403 ? "Solo un admin puede cambiar el plan." : "";
        toast.error(`No pudimos actualizar el plan. El interruptor volvió a su estado anterior.${detail ? ` ${detail}` : ""}`);
        return;
      }
      const body = await res.json().catch(() => ({}));
      const changed: { source: string; is_active: boolean }[] = Array.isArray(body?.changed) ? body.changed : [];
      const mine = changed.find((c) => c.source === source);
      if (mine) toast.success(`Plan actualizado: ${opt.label} ${mine.is_active ? opt.on : opt.off}.`);
      else toast.info(`${opt.label} ya estaba así, no hubo cambios.`);
      await loadSources(true);
    } catch {
      revert();
      toast.error("No pudimos actualizar el plan. Revisa tu conexión: el interruptor volvió a su estado anterior.");
    } finally {
      setAssigningId(null);
    }
  };

  const [historyCompany, setHistoryCompany] = useState<Company | null>(null);
  const [historyLogs, setHistoryLogs] = useState<ImportLogEntry[]>([]);
  const [historyRecords, setHistoryRecords] = useState<FinancialRecordRow[]>([]);
  const [historyMetricDefs, setHistoryMetricDefs] = useState<FinancialMetricDef[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  // Distingue "la request falló" de "no hay datos todavía" — antes un 500
  // real (visto en vivo contra list-import-log) caía silencioso al mismo
  // estado vacío que "nunca reportó nada", violando el requisito explícito
  // de que todo error se pueda ver sin mirar código/GCP.
  const [historyErrors, setHistoryErrors] = useState<{ logs: boolean; records: boolean }>({ logs: false, records: false });

  const loadHistory = async (c: Company) => {
    setLoadingHistory(true);
    setHistoryErrors({ logs: false, records: false });
    try {
      const qs = `?company_id=${encodeURIComponent(c.company_id)}`;
      const [logsRes, recordsRes, metricsRes] = await Promise.all([
        fetch(`${LIST_FINANCIAL_IMPORT_LOG_URL}${qs}`, { credentials: "include" }),
        fetch(`${LIST_FINANCIAL_RECORDS_URL}${qs}`, { credentials: "include" }),
        fetch(`${LIST_FINANCIAL_METRICS_URL}${qs}`, { credentials: "include" }),
      ]);
      if (logsRes.ok) {
        const logsData = await logsRes.json();
        setHistoryLogs(Array.isArray(logsData?.logs) ? logsData.logs : []);
      } else {
        setHistoryLogs([]);
        setHistoryErrors((e) => ({ ...e, logs: true }));
      }
      if (recordsRes.ok) {
        const recordsData = await recordsRes.json();
        setHistoryRecords(Array.isArray(recordsData?.records) ? recordsData.records : []);
      } else {
        setHistoryRecords([]);
        setHistoryErrors((e) => ({ ...e, records: true }));
      }
      const metricsData = metricsRes.ok ? await metricsRes.json() : null;
      setHistoryMetricDefs(Array.isArray(metricsData?.metrics) ? metricsData.metrics : []);
    } catch {
      setHistoryLogs([]);
      setHistoryRecords([]);
      setHistoryMetricDefs([]);
      setHistoryErrors({ logs: true, records: true });
    } finally {
      setLoadingHistory(false);
    }
  };

  const openHistory = (c: Company) => {
    setHistoryCompany(c);
    loadHistory(c);
  };

  // Columnas 100% dinámicas: cualquier input_key que tenga al menos un valor
  // cargado se muestra, custom o del catálogo default de Acquisition/
  // Retention incluidos — no solo los 8 campos originales. El label sale de
  // la métrica actual con ese input_key; si ya no existe (renombrada o
  // borrada), se muestra el campo crudo tal cual para no ocultar datos.
  const historyColumns = useMemo(() => {
    const labelByKey = new Map<string, string>();
    for (const def of historyMetricDefs) {
      if (def.metric_type === "input" && def.input_key) labelByKey.set(def.input_key, def.name);
    }
    const keysWithData = new Set<string>();
    for (const r of historyRecords) {
      for (const [key, value] of Object.entries(r)) {
        if (key === "period" || value == null) continue;
        keysWithData.add(key);
      }
    }
    return Array.from(keysWithData).map((key) => ({ key, label: labelByKey.get(key) ?? key }));
  }, [historyMetricDefs, historyRecords]);

  // CRUD de registros puntuales (Fase 5, backend confirmado 2026-09-21,
  // Bloque 2) — edición/eliminación de un (período, métrica) puntual.
  const [editingRecord, setEditingRecord] = useState<{ period: string; metric: string; label: string; value: number } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingRecord, setSavingRecord] = useState(false);
  const [recordErrors, setRecordErrors] = useState<RowError[]>([]);

  const openEditRecord = (period: string, metric: string, label: string, value: number) => {
    setEditingRecord({ period, metric, label, value });
    setEditValue(String(value));
    setRecordErrors([]);
  };

  const saveRecord = async () => {
    if (!historyCompany || !editingRecord) return;
    const value = Number(editValue);
    if (Number.isNaN(value)) {
      toast.error("Valor inválido");
      return;
    }
    setSavingRecord(true);
    try {
      const res = await fetch(UPDATE_FINANCIAL_RECORD_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: historyCompany.company_id,
          period: editingRecord.period,
          metric: editingRecord.metric,
          value,
        }),
      });
      if (await handleGatewayError(res)) return;
      const data = (await res.json()) as { row_errors: RowError[] };
      if (data.row_errors.length > 0) {
        setRecordErrors(data.row_errors);
        toast.error("El valor no se guardó. Revisa el motivo abajo");
        return;
      }
      toast.success("Valor actualizado");
      setEditingRecord(null);
      loadHistory(historyCompany);
      loadStatuses();
    } catch {
      toast.error("No se pudo guardar");
    } finally {
      setSavingRecord(false);
    }
  };

  const [deletingRecord, setDeletingRecord] = useState<{ period: string; metric: string; label: string } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const confirmDeleteRecord = async () => {
    if (!historyCompany || !deletingRecord) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(DELETE_FINANCIAL_RECORD_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: historyCompany.company_id,
          period: deletingRecord.period,
          metric: deletingRecord.metric,
        }),
      });
      if (await handleGatewayError(res)) return;
      toast.success("Registro eliminado");
      setDeletingRecord(null);
      loadHistory(historyCompany);
      loadStatuses();
    } catch {
      toast.error("No se pudo eliminar");
    } finally {
      setDeletingBusy(false);
    }
  };

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  const visibleCompanies = companyFilter === "all" ? companies : companies.filter((c) => c.company_id === companyFilter);

  return (
    <AppLayout>
      <div className="page-container">
        <BackLink to="/admin" label="Volver a Ecosistema CloudValley" className="mb-6" />
        <PageHeader title="Planes y datos" subtitle="Qué plan tiene cada startup y el seguimiento de sus reportes mensuales." />

        <DataTableToolbar
          className="items-start"
          filters={
            <>
              <div>
                <TextField label="Período" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} hint="Por defecto, el último mes cerrado." className="w-field-lg max-w-full" />
              </div>
              {/* Misma columna y separación que TextField: etiquetas y controles quedan a la misma altura. */}
              <div className="flex flex-col gap-2">
                <Label htmlFor="financial-company">Startup</Label>
                <Select value={companyFilter} onValueChange={setCompanyFilter}>
                  <SelectTrigger id="financial-company" className="w-field-lg"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas</SelectItem>
                    {companies.map((c) => (
                      <SelectItem key={c.company_id} value={c.company_id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          }
        />

        {sourcesError !== null && !loadingSources && (
          <LoadError what="el plan de cada startup" status={sourcesError} onRetry={() => loadSources()} forbiddenHint="Solo un admin puede verlo." className="mb-6" />
        )}

        {planQuery.isError && (
          <LoadError what="el plan efectivo de cada startup" status={errorStatus(planQuery.error)} onRetry={() => void planQuery.refetch()} forbiddenHint="Solo un admin puede verlo." className="mb-6" />
        )}
        {planQuery.data?.truncated && (
          <p role="status" className="mb-4 text-xs text-text-secondary">Mostramos el plan de las primeras 1.000 startups. Para ver el resto, abre su ficha.</p>
        )}

        {statusesError && !loadingStatuses && (
          <LoadError what="los datos cargados de cada startup" status={statusesError.status} onRetry={() => void loadStatuses()} forbiddenHint="Solo un admin puede verlos." className="mb-6" />
        )}

        {loadingStatuses ? (
          <SkeletonSection rows={5} columns={4} />
        ) : companiesError ? (
          <LoadError what="las startups" status={errorStatus(companiesError)} onRetry={() => void refetchCompanies()} forbiddenHint="Solo un admin puede verlas." />
        ) : (
          <DataTable
            columns={[
              { header: "Startup", cell: (c: Company) => <span className="font-medium">{c.name}</span> },
              {
                header: periodHeader(period),
                cell: (c: Company) => {
                  if (statusesError) return <span className="text-text-secondary">—</span>;
                  const entry = statuses[c.company_id];
                  if (!entry) return <Badge variant="neutral">Sin cargar</Badge>;
                  const cfg = STATUS_CONFIG[entry.status];
                  return (
                    <button
                      type="button"
                      onClick={() => openHistory(c)}
                      className="hit-target inline-flex rounded-pill"
                      title={entry.status === "con_errores" ? "Ver el motivo en el historial" : undefined}
                    >
                      <Badge variant={cfg.variant}>{cfg.label}</Badge>
                    </button>
                  );
                },
              },
              {
                header: "Plan",
                cell: (c: Company) => {
                  const entry = planByCompany.get(c.company_id);
                  const eff = entry?.effective;
                  return (
                    <div className="flex flex-col gap-2">
                      <div className="text-xs">
                        {planQuery.isLoading ? (
                          <LoadingState variant="inline" className="text-xs" />
                        ) : planQuery.isError ? (
                          <span className="text-text-secondary">—</span>
                        ) : !eff || !eff.tier ? (
                          <span className="text-text-secondary">{entry?.missing_plan ? "Sin plan cargado (se trata como Basic)" : "—"}</span>
                        ) : (
                          <>
                            <span className="block text-text font-medium">
                              {PLAN_LABELS[eff.tier]}
                              {eff.state ? `, ${PLAN_STATE_LABELS[eff.state].toLowerCase()}` : ""}
                            </span>
                            <span className="block text-text-secondary">
                              {formatPlanDate(eff.valid_until) ? `Hasta el ${formatPlanDate(eff.valid_until)}` : "Sin vencimiento"}
                              {entry && entry.sources.length > 0 ? ` · ${entry.sources.length} plan${entry.sources.length === 1 ? "" : "es"} asignado${entry.sources.length === 1 ? "" : "s"}` : ""}
                            </span>
                          </>
                        )}
                      </div>
                      <Button size="sm" variant="secondary" className="self-start" onClick={() => setManagingPlan(c)} aria-label={`Gestionar el plan de ${c.name}`}>
                        Gestionar plan
                      </Button>
                      {loadingSources ? (
                        <LoadingState variant="inline" className="text-xs" />
                      ) : (
                        plans[c.company_id] &&
                        PLAN_OPTIONS.map((opt) => (
                            <Switch
                              key={opt.id}
                              label={opt.label}
                              hint={opt.help}
                              checked={plans[c.company_id][opt.id]}
                              disabled={assigningId === c.company_id}
                              onCheckedChange={(checked) => assignSource(c.company_id, opt.id, checked)}
                              aria-label={`${opt.label} de ${c.name}`}
                            />
                        ))
                      )}
                    </div>
                  );
                },
              },
              {
                header: "Acciones",
                align: "right",
                cell: (c: Company) => (
                  <Button size="sm" variant="ghost" onClick={() => openHistory(c)}>
                    <History aria-hidden="true" /> Historial
                  </Button>
                ),
              },
            ]}
            rows={visibleCompanies}
            rowKey={(c) => c.company_id}
            emptyLabel={
              companies.length > 0 ? (
                <EmptyState
                  bordered={false}
                  icon={Building2}
                  title="Ninguna startup coincide."
                  description="La startup del filtro no está en la lista. Quita el filtro para ver todas."
                  action={{ label: "Quitar filtro", onClick: () => setCompanyFilter("all") }}
                />
              ) : (
                <EmptyState
                  bordered={false}
                  icon={Building2}
                  title="No hay startups todavía."
                  description="Aquí verás el plan, quién paga y el reporte mensual de cada startup. Crea la primera desde Startups."
                  action={{ label: "Abrir Startups", onClick: () => navigate("/admin/companies") }}
                />
              )
            }
          />
        )}
      </div>

      <FormDialog
        size="xwide"
        open={!!managingPlan}
        onOpenChange={(o) => !o && setManagingPlan(null)}
        title={`Plan de ${managingPlan?.name}`}
        description="Plan que rige hoy, quién paga y hasta cuándo. Cada cambio pide un motivo y queda registrado."
        footer={
          <Button variant="secondary" onClick={() => setManagingPlan(null)}>
            Cerrar
          </Button>
        }
      >
        {managingPlan && <CompanyPlanPanel companyId={managingPlan.company_id} companyName={managingPlan.name} />}
      </FormDialog>

      <FormDialog
        size="xwide"
        open={!!historyCompany}
        onOpenChange={(o) => !o && setHistoryCompany(null)}
        title={`Historial de ${historyCompany?.name}`}
        description="Valores reportados por período e intentos de carga, incluidos los que fallaron."
        footer={
          <Button variant="secondary" onClick={() => setHistoryCompany(null)}>
            Cerrar
          </Button>
        }
      >
        {loadingHistory ? (
          <LoadingState />
        ) : (
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-medium text-text mb-3">Valores reportados</h3>
              {historyErrors.records ? (
                <EmptyState
                  bordered={false}
                  icon={AlertTriangle}
                  title="No se pudieron cargar los valores reportados."
                  description="Hubo un error consultando el servidor. No significa que no haya datos."
                  action={{ label: "Reintentar carga", onClick: () => historyCompany && void loadHistory(historyCompany) }}
                  className="p-6"
                />
              ) : historyRecords.length === 0 ? (
                <EmptyState bordered={false} icon={History} title="Todavía no hay ningún valor cargado." description="Aquí verás los valores por período, para corregirlos o eliminarlos. Aparecerán cuando la startup cargue su primer dato." className="p-6" />
              ) : (
                <DataTable
                  columns={[
                    { header: "Período", cellClassName: "align-middle", cell: (r: FinancialRecordRow) => <span className="font-medium whitespace-nowrap">{r.period}</span> },
                    ...historyColumns.map((col) => ({
                      header: col.label,
                      align: "right" as const,
                      cellClassName: "px-3 align-middle",
                      headerClassName: "px-3",
                      cell: (r: FinancialRecordRow) => {
                        const value = r[col.key];
                        if (value == null) return <span className="text-text-secondary">Sin dato</span>;
                        return (
                          <div className={styles.historyCell}>
                            <IconButton
                              size="sm"
                              variant="ghost"
                              label={`Editar ${col.label} de ${r.period}`}
                              icon={<Pencil aria-hidden="true" />}
                              onClick={() => openEditRecord(r.period, col.key, col.label, value)}
                            />
                            <IconButton
                              size="sm"
                              variant="danger"
                              label={`Eliminar ${col.label} de ${r.period}`}
                              icon={<Trash2 aria-hidden="true" />}
                              onClick={() => setDeletingRecord({ period: r.period, metric: col.key, label: col.label })}
                            />
                            <span className="tabular-nums">{value.toLocaleString()}</span>
                          </div>
                        );
                      },
                    })),
                  ]}
                  rows={historyRecords.slice().sort((a, b) => (a.period < b.period ? 1 : -1))}
                  rowKey={(r) => r.period}
                  emptyLabel="Sin datos"
                />
              )}
            </div>
            <div>
              <h3 className="text-base font-medium text-text mb-3">Intentos de carga</h3>
              <ImportLogTable
                logs={historyLogs}
                emptyLabel={
                  historyErrors.logs
                    ? "No se pudo cargar el historial de importaciones: hubo un error del servidor, reintenta en unos minutos."
                    : "Todavía no hay intentos de carga. Aparecerán aquí, también los que fallen, cuando la startup cargue datos."
                }
              />
            </div>
          </div>
        )}
      </FormDialog>

      <FormDialog
        size="narrow"
        open={!!editingRecord}
        onOpenChange={(o) => !o && setEditingRecord(null)}
        title={`Editar ${editingRecord?.label} (${editingRecord?.period})`}
        description="Corrige el valor de esta métrica para este período puntual."
        onSubmit={saveRecord}
        submitLabel="Guardar"
        busy={savingRecord}
      >
        <TextField label="Valor" type="number" value={editValue} onChange={(e) => setEditValue(e.target.value)} autoFocus />
        {recordErrors.length > 0 && (
          <ul className="mt-2 space-y-1">
            {recordErrors.map((e, i) => (
              <li key={i} className="text-xs text-danger">
                <span className="font-medium">{e.field}</span>: {e.reason}
              </li>
            ))}
          </ul>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={!!deletingRecord}
        onOpenChange={(o) => !o && setDeletingRecord(null)}
        title={`¿Eliminar ${deletingRecord?.label} de ${deletingRecord?.period}?`}
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={confirmDeleteRecord}
        busy={deletingBusy}
      />
    </AppLayout>
  );
}
