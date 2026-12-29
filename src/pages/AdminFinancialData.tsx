import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { SkeletonSection } from "@/components/SkeletonSection";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { EmptyState } from "@/components/EmptyState";
import { ImportLogTable } from "@/components/financial/ImportLogTable";
import { useAuth } from "@/contexts/AuthContext";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { Badge, Button, IconButton, Switch, TextField, type BadgeVariant } from "@/components/ds";
import { Label } from "@/components/ui/label";
import { normalizeReportStatusEntries } from "@/lib/reportStatus";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import { TextAreaField } from "@/components/ds";
import { PLAN_LABELS, PLAN_STATE_LABELS, fetchAllCompanyPlans, formatPlanDate } from "@/lib/plans";
import { handleGatewayError } from "@/lib/adminGateway";
import { errorStatus } from "@/lib/loadError";
import {
  ASSIGN_FINANCIAL_SOURCE_URL,
  LIST_FINANCIAL_SOURCES_URL,
  LIST_FINANCIAL_REPORT_STATUS_URL,
  LIST_FINANCIAL_IMPORT_LOG_URL,
  LIST_FINANCIAL_RECORDS_URL,
  LIST_FINANCIAL_METRICS_URL,
  type ReportStatus,
  type ReportStatusEntry,
  type ImportLogEntry,
  type FinancialMetricDef,
  type FinancialRecordRow,
} from "@/lib/financialData";
import { deleteRecord, updateRecord } from "@/lib/workbookSync";
import { WorkbookApiError } from "@/lib/workbookAnalysis";
import { toast } from "sonner";
import { History, Building2, Pencil, AlertTriangle } from "lucide-react";
import { API_BASE_URL } from "@/lib/apiConfig";
import { lastCompletePeriod, periodName } from "@/lib/variation";
import styles from "./AdminFinancialData.module.css";

const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;

type Company = { company_id: string; name: string; is_active: boolean };

// El plan efectivo y sus fuentes salen de `manage-plans` y se gestionan en "Gestionar plan". Las planillas con IA
// (premium) dejaron de ser un interruptor: `assign-source` ya no acepta `sheet` (responde 400 plan_managed_by_manage_plans).
// Acá queda solo la carga manual, que viene incluida en toda startup y el admin puede pausar.
type PlanFlag = "manual_form";
type PlanState = { manual_form: boolean; paused_reason: string | null; paused_at: string | null };

// Motivo de la pausa (ADM-21): el servidor exige de 3 a 500 caracteres al pausar; vacío o solo espacios cuenta como ausente.
const REASON_MIN = 3;
const REASON_MAX = 500;
const REASON_HELP = "Nota interna: la startup no la ve. No incluyas datos personales.";
const PLAN_OPTIONS: { id: PlanFlag; label: string; help: string; on: string; off: string }[] = [
  { id: "manual_form", label: "Carga manual (incluida)", help: "Incluida en todos los planes. Páusala solo si hace falta.", on: "activa", off: "pausada" },
];

// Revisado 2026-09-21 (Fase 5): antes texto de color plano — el estado
// "reported" usaba text-foreground, indistinguible de una etiqueta neutra.
// Ahora siempre Badge, mismo criterio que StatusBadge en el resto de admin.
const STATUS_CONFIG: Record<ReportStatus, { label: string; variant: BadgeVariant }> = {
  reported: { label: "Con datos", variant: "success" },
  pending: { label: "Sin cargar", variant: "neutral" },
  with_errors: { label: "Con errores", variant: "danger" },
};

/** "2026-11" -> "noviembre 2026". Un período mal formado se muestra tal cual. */
const PERIOD_WINDOW_MONTHS = 36;
const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
// Válido: formato AAAA-MM y no posterior al mes en curso (un período futuro no tiene datos que pedir).
const isValidPeriod = (p: string) => PERIOD_RE.test(p) && p <= currentMonthKey();
const currentMonthKey = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
};

function monthLabel(period: string): string {
  return /^\d{4}-\d{2}$/.test(period) ? `${periodName(period)} ${period.slice(0, 4)}` : period;
}

type EditingRecord = { period: string; metric: string; label: string; value: number; recordId: string };

const DELETE_WARNING =
  "Esta acción no se puede deshacer. La startup y los fondos que ven datos en vivo dejan de ver este valor. Los fondos con un Update de valores fijos siguen viendo el número enviado. El estado de carga del mes no se actualiza.";

/** "2026-11" -> "Datos de noviembre 2026". Un período vacío o mal formado no inventa un mes. */
function periodHeader(period: string): string {
  if (!/^\d{4}-\d{2}$/.test(period)) return "Datos del período";
  return `Datos de ${periodName(period)} ${period.slice(0, 4)}`;
}

// Motivo interno de la pausa. Es texto de un tercero: se pinta siempre como texto de React.
// `paused_by` es un id de sesión, no un nombre: esta pantalla no tiene con qué resolverlo, así que no se muestra.
function pausedHead(plan: PlanState): string {
  const date = formatPlanDate(plan.paused_at);
  return date ? `Pausada el ${date}` : "Pausada";
}

function PausedNote({ plan }: { plan: PlanState }) {
  // Con la carga manual activa no hay nada que decir. Pausada sin fecha ni motivo (pausa anterior a esta función o servidor viejo): "Pausada".
  if (plan.manual_form) return null;
  const head = pausedHead(plan);
  const reason = plan.paused_reason;
  // Una sola nota, bajo los interruptores. Por debajo de sm la columna es angosta: solo "Pausada el {fecha}" (el motivo completo
  // se lee al abrir "Reactivar"). Desde sm: con el motivo, con tope de 3 líneas (`line-clamp-3` sin ninguna clase `block`, que pisaría
  // su `display`) y el texto entero en `title`. La sangría alineada con la etiqueta del interruptor también es solo desde sm.
  return (
    <p className={`${styles.pausedNote} w-full min-w-0 break-words line-clamp-3 text-xs text-text-secondary`} title={reason ? `${head}: ${reason}` : head}>
      {head}
      {reason && <span className="max-sm:hidden">{`: ${reason}`}</span>}
    </p>
  );
}

export default function AdminFinancialData() {
  const { isAdmin, loading } = useAuth();
  const navigate = useNavigate();

  const [period, setPeriod] = useUrlState<string>("period", lastCompletePeriod(), { replace: true });
  const [companyFilter, setCompanyFilter] = useUrlState<string>("company", "all", { replace: true });
  const [statuses, setStatuses] = useState<Record<string, ReportStatusEntry>>({});
  // Selector de mes del catálogo: 36 meses hasta el mes en curso, del más nuevo al más viejo. Un período de la URL
  // fuera de esa ventana lo muestra PeriodSelect igual, para no desfasar el selector.
  const periodOptions = useMemo(() => {
    const now = new Date();
    return Array.from({ length: PERIOD_WINDOW_MONTHS }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      return `${d.getFullYear()}-${d.getMonth() + 1}`;
    });
  }, []);
  const periodValue = useMemo(() => {
    const m = /^(\d{4})-(\d{2})$/.exec(period);
    const ok = m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
    const [y, mo] = (ok ? [m[1], m[2]] : lastCompletePeriod().split("-")) as [string, string];
    return { year: Number(y), month: Number(mo) };
  }, [period]);
  // Un ?period= inválido en la URL vuelve al último mes cerrado, en vez de pedir un período roto al servidor.
  useEffect(() => {
    if (!isValidPeriod(period)) setPeriod(lastCompletePeriod());
  }, [period, setPeriod]);
  const [loadingStatuses, setLoadingStatuses] = useState(true);
  const [statusesError, setStatusesError] = useState<{ status: number | null } | null>(null);
  const [plans, setPlans] = useState<Record<string, PlanState>>({});
  const [loadingSources, setLoadingSources] = useState(true);
  const [sourcesError, setSourcesError] = useState<number | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  // Diálogo de pausa o reanudación de la carga manual: el interruptor no se mueve hasta que el servidor confirma.
  const [toggleTarget, setToggleTarget] = useState<{ company: Company; enable: boolean } | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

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
  // La ficha vuelve aquí con el mismo período y filtro (ADM-24): se pasa en el estado del router, no en la URL de la ficha.
  const location = useLocation();

  const loadStatuses = async () => {
    if (!isValidPeriod(period)) return; // el efecto de arriba ya lo reemplaza por el último mes cerrado
    setLoadingStatuses(true);
    try {
      const params = new URLSearchParams({ period });
      if (companyFilter !== "all") params.set("company_id", companyFilter);
      const res = await fetch(`${LIST_FINANCIAL_REPORT_STATUS_URL}?${params.toString()}`, { credentials: "include" });
      if (!res.ok) {
        // Un dato que no cargó no es "Sin cargar": se guarda el error y la tabla muestra "Sin dato".
        setStatuses({});
        setStatusesError({ status: res.status });
        return;
      }
      const data = await res.json();
      const list: ReportStatusEntry[] = Array.isArray(data?.statuses) ? normalizeReportStatusEntries<ReportStatusEntry>(data.statuses) : [];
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
      const list: { company_id: string; manual_form_enabled?: boolean; paused_reason?: unknown; paused_at?: unknown }[] = Array.isArray(data?.sources) ? data.sources : [];
      // Un servidor viejo no manda paused_*: quedan en null y no se muestra nada extra.
      setPlans(
        Object.fromEntries(
          list.map((s) => [
            s.company_id,
            {
              manual_form: s.manual_form_enabled === true,
              paused_reason: typeof s.paused_reason === "string" && s.paused_reason.trim() ? s.paused_reason : null,
              paused_at: typeof s.paused_at === "string" ? s.paused_at : null,
            },
          ]),
        ),
      );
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

  // assign-source con `set` toca solo la fuente indicada. El interruptor no se mueve antes de confirmar: abre el diálogo
  // (motivo obligatorio al pausar, opcional al reanudar) y refleja el estado real que devuelve list-sources.
  const openToggle = (company: Company, enable: boolean) => {
    setToggleTarget({ company, enable });
    setReasonText("");
    setReasonError(null);
  };
  const closeToggle = () => {
    if (assigningId) return;
    setToggleTarget(null);
  };
  // La ayuda y el contador no desaparecen cuando hay un error: van junto a él.
  const reasonHint = `${REASON_HELP} ${reasonText.length}/${REASON_MAX}`;
  const reasonTrimmed = reasonText.trim();
  const reasonLengthError = reasonTrimmed.length > REASON_MAX ? `Máximo ${REASON_MAX} caracteres.` : null;
  const confirmToggle = async () => {
    if (!toggleTarget) return;
    const { company, enable } = toggleTarget;
    const company_id = company.company_id;
    const source: PlanFlag = "manual_form";
    const opt = PLAN_OPTIONS.find((o) => o.id === source)!;
    if (!enable && reasonTrimmed.length < REASON_MIN) {
      setReasonError(`Escribe un motivo de al menos ${REASON_MIN} caracteres.`);
      return;
    }
    if (reasonLengthError) {
      setReasonError(reasonLengthError);
      return;
    }
    setReasonError(null);
    setAssigningId(company_id);
    try {
      const res = await fetch(ASSIGN_FINANCIAL_SOURCE_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id, set: { [source]: enable }, ...(reasonTrimmed ? { reason: reasonTrimmed } : {}) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const text = typeof body?.message === "string" && body.message ? body.message : typeof body?.error === "string" && /\s/.test(body.error.trim()) ? body.error : "";
        if (body?.code === "reason_required" || body?.code === "reason_invalid") {
          // El motivo se corrige en el mismo diálogo; el interruptor sigue como estaba.
          setReasonError(text || "Revisa el motivo e inténtalo de nuevo.");
          return;
        }
        setToggleTarget(null);
        const detail = text || (res.status === 403 ? "Solo un admin puede cambiar el plan." : "");
        toast.error(`No pudimos actualizar el plan. El interruptor sigue como estaba.${detail ? ` ${detail}` : ""}`);
        return;
      }
      const body = await res.json().catch(() => ({}));
      const changed: { source: string; is_active: boolean }[] = Array.isArray(body?.changed) ? body.changed : [];
      const mine = changed.find((c) => c.source === source);
      setToggleTarget(null);
      if (mine) toast.success(`Plan actualizado: ${opt.label} ${mine.is_active ? opt.on : opt.off}.`);
      else toast.info(`${opt.label} ya estaba así, no hubo cambios.`);
      await loadSources(true);
    } catch {
      setToggleTarget(null);
      toast.error("No pudimos actualizar el plan. Revisa tu conexión: el interruptor sigue como estaba.");
    } finally {
      setAssigningId(null);
    }
  };

  const [historyCompany, setHistoryCompany] = useState<Company | null>(null);
  const [historyLogs, setHistoryLogs] = useState<ImportLogEntry[]>([]);
  const [historyRecords, setHistoryRecords] = useState<FinancialRecordRow[]>([]);
  // Id de cada valor en `records` (período -> input_key -> id): es lo que piden update-record y delete-record.
  const [historyRecordIds, setHistoryRecordIds] = useState<Record<string, Record<string, string>>>({});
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
        setHistoryRecordIds(recordsData?.record_ids && typeof recordsData.record_ids === "object" ? recordsData.record_ids : {});
      } else {
        setHistoryRecords([]);
        setHistoryRecordIds({});
        setHistoryErrors((e) => ({ ...e, records: true }));
      }
      const metricsData = metricsRes.ok ? await metricsRes.json() : null;
      setHistoryMetricDefs(Array.isArray(metricsData?.metrics) ? metricsData.metrics : []);
    } catch {
      setHistoryLogs([]);
      setHistoryRecords([]);
      setHistoryRecordIds({});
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

  // Corregir o eliminar un valor suelto (período, métrica) con el `record_id` que entrega list-records.
  const [editingRecord, setEditingRecord] = useState<EditingRecord | null>(null);
  const [editValue, setEditValue] = useState("");
  const [recordBusy, setRecordBusy] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  // La confirmación de borrado vive dentro del mismo diálogo de edición (sin un tercer diálogo).
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmingDelete) backRef.current?.focus();
  }, [confirmingDelete]);
  // Mientras se envía, los botones quedan deshabilitados y el foco cae al contenedor del diálogo. Si falla, vuelve a un botón
  // (en la confirmación de borrado, al seguro "Volver"; en la edición, a "Guardar").
  useEffect(() => {
    if (recordBusy || !recordError) return;
    (confirmingDelete ? backRef : saveRef).current?.focus();
  }, [recordBusy, recordError, confirmingDelete]);

  const openEditRecord = (record: EditingRecord) => {
    setEditingRecord(record);
    setEditValue(String(record.value));
    setRecordError(null);
    setConfirmingDelete(false);
  };
  const closeEditRecord = () => {
    setEditingRecord(null);
    setConfirmingDelete(false);
  };
  // Escape y la X: en modo confirmación vuelven a la edición; en edición cierran.
  const dismissEditRecord = () => {
    if (!confirmingDelete) return closeEditRecord();
    setConfirmingDelete(false);
    setRecordError(null);
  };
  const reloadAfterChange = (company: Company) => {
    loadHistory(company);
    loadStatuses();
  };
  const failRecord = (err: unknown, fallback: string) => {
    if (err instanceof WorkbookApiError && err.status === 404) {
      toast.error("No encontramos ese valor");
      closeEditRecord();
      if (historyCompany) reloadAfterChange(historyCompany);
      return;
    }
    setRecordError(err instanceof Error && err.message ? err.message : fallback);
  };

  const saveRecord = async () => {
    if (!historyCompany || !editingRecord) return;
    const value = Number(editValue);
    // Un campo vacío no es un cero.
    if (editValue.trim() === "" || !Number.isFinite(value)) {
      setRecordError("Escribe el nuevo valor como número. Para dejar el mes sin dato, elimina el valor.");
      return;
    }
    setRecordBusy(true);
    setRecordError(null);
    try {
      const res = await updateRecord({ company_id: historyCompany.company_id, record_id: editingRecord.recordId, value });
      toast.success(res.changed ? "Valor actualizado" : "El valor ya estaba así");
      closeEditRecord();
      reloadAfterChange(historyCompany);
    } catch (err) {
      failRecord(err, "No pudimos guardar el valor. Prueba de nuevo.");
    } finally {
      setRecordBusy(false);
    }
  };

  const removeRecord = async () => {
    if (!historyCompany || !editingRecord) return;
    setRecordBusy(true);
    setRecordError(null);
    try {
      const res = await deleteRecord({ company_id: historyCompany.company_id, record_id: editingRecord.recordId });
      toast.success("Valor eliminado");
      for (const n of res.notes ?? []) toast.message(n.message);
      closeEditRecord();
      reloadAfterChange(historyCompany);
    } catch (err) {
      failRecord(err, "No pudimos eliminar el valor. Prueba de nuevo.");
    } finally {
      setRecordBusy(false);
    }
  };

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  const visibleCompanies = companyFilter === "all" ? companies : companies.filter((c) => c.company_id === companyFilter);

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader title="Planes y datos" subtitle="Qué plan tiene cada startup y el seguimiento de sus reportes mensuales." />

        <DataTableToolbar
          className="items-start"
          filters={
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="financial-period">Período</Label>
                <PeriodSelect
                  id="financial-period"
                  aria-describedby="financial-period-ayuda"
                  className="w-field-lg max-w-full"
                  period={periodValue}
                  options={periodOptions}
                  onChange={({ month, year }) => setPeriod(`${year}-${String(month).padStart(2, "0")}`)}
                />
                <p id="financial-period-ayuda" className="text-sm text-text-secondary">Por defecto, el último mes cerrado.</p>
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
              { header: "Startup", cell: (c: Company) => (
                  <span className="font-medium">{c.name}</span>
                ),
              },
              {
                header: periodHeader(period),
                cell: (c: Company) => {
                  if (statusesError) return <span className="text-text-secondary">Sin dato</span>;
                  const entry = statuses[c.company_id];
                  if (!entry) return <Badge variant="neutral">Sin cargar</Badge>;
                  // Un estado que el servidor agregue y la pantalla no conozca se muestra como "Sin dato", no se rompe la tabla ni se inventa un estado.
                  const cfg = STATUS_CONFIG[entry.status] ?? { label: "Sin dato", variant: "neutral" as const };
                  return (
                    <button
                      type="button"
                      onClick={() => openHistory(c)}
                      className="hit-target inline-flex rounded-pill"
                      title={entry.status === "with_errors" ? "Ver el motivo en el historial" : undefined}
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
                          <span className="text-text-secondary">Sin dato</span>
                        ) : !eff || !eff.tier ? (
                          <span className="text-text-secondary">{entry?.missing_plan ? "Sin plan cargado (se trata como Basic)" : "Sin dato"}</span>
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
                      <Button asChild size="sm" variant="secondary" className="self-start">
                        <Link
                          to={`/admin/startup/${c.company_id}?block=plan`}
                          state={{ backTo: `/admin/financial-data${location.search}`, backLabel: "Volver a Planes y datos" }}
                          aria-label={`Gestionar el plan de ${c.name}`}
                        >
                          Gestionar plan
                        </Link>
                      </Button>
                      {loadingSources ? (
                        <LoadingState variant="inline" className="text-xs" />
                      ) : (
                        plans[c.company_id] && (
                          <>
                            {PLAN_OPTIONS.map((opt) => (
                              <Switch
                                key={opt.id}
                                label={opt.label}
                                hint={opt.help}
                                checked={plans[c.company_id][opt.id]}
                                disabled={assigningId === c.company_id}
                                onCheckedChange={(checked) => openToggle(c, checked)}
                                aria-label={`${opt.label} de ${c.name}`}
                              />
                            ))}
                            <PausedNote plan={plans[c.company_id]} />
                          </>
                        )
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
        size="narrow"
        open={!!toggleTarget}
        onOpenChange={(o) => !o && closeToggle()}
        title={toggleTarget?.enable ? "Reactivar la carga manual" : "Pausar la carga manual"}
        description={
          toggleTarget?.enable
            ? `${toggleTarget.company.name} volverá a poder cargar datos a mano.`
            : toggleTarget
              ? `${toggleTarget.company.name} no podrá cargar datos a mano hasta que lo reactives. Sus datos y reportes no se tocan.`
              : ""
        }
        submitLabel={toggleTarget?.enable ? "Reactivar carga manual" : "Pausar carga manual"}
        busy={!!assigningId}
        onSubmit={() => void confirmToggle()}
      >
        {toggleTarget?.enable && plans[toggleTarget.company.company_id] && !plans[toggleTarget.company.company_id].manual_form && (
          <p className="mb-4 break-words text-sm text-text-secondary">
            {`${pausedHead(plans[toggleTarget.company.company_id])}.`}
            {plans[toggleTarget.company.company_id].paused_reason ? ` Motivo: ${plans[toggleTarget.company.company_id].paused_reason}` : ""}
          </p>
        )}
        <TextAreaField
          id="pausa-motivo"
          label={toggleTarget?.enable ? "Motivo (opcional)" : "Motivo"}
          hint={reasonError ? undefined : reasonHint}
          value={reasonText}
          onChange={(e) => {
            setReasonText(e.target.value);
            setReasonError(null);
          }}
          error={reasonError ?? undefined}
          // Siempre apunta a la ayuda: sin error la ayuda es el mensaje del campo; con error, el error más la ayuda aparte.
          aria-describedby={reasonError ? "pausa-motivo-mensaje pausa-motivo-ayuda" : "pausa-motivo-mensaje"}
          required={!toggleTarget?.enable}
          autoFocus
        />
        {/* Con error, el campo pinta solo el error: la ayuda y el contador van aparte, debajo, en color secundario. */}
        {reasonError && (
          <p id="pausa-motivo-ayuda" className="mt-2 text-sm text-text-secondary">
            {reasonHint}
          </p>
        )}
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
                        const recordId = historyRecordIds[r.period]?.[col.key];
                        return (
                          <div className={styles.historyCell}>
                            {recordId && (
                              <IconButton
                                size="sm"
                                variant="ghost"
                                label={`Editar ${col.label} de ${r.period}`}
                                icon={<Pencil aria-hidden="true" />}
                                onClick={() => openEditRecord({ period: r.period, metric: col.key, label: col.label, value, recordId })}
                              />
                            )}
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
        onOpenChange={(o) => !o && dismissEditRecord()}
        title={
          editingRecord
            ? confirmingDelete
              ? `¿Eliminar ${editingRecord.label} de ${monthLabel(editingRecord.period)}?`
              : `Editar ${editingRecord.label} (${monthLabel(editingRecord.period)})`
            : ""
        }
        description={confirmingDelete ? DELETE_WARNING : "Corrige el valor de esta métrica para este período puntual."}
        busy={recordBusy}
        error={recordError}
        footerClassName={confirmingDelete ? undefined : "sm:justify-between"}
        footer={
          confirmingDelete ? (
            <>
              <Button key="volver" ref={backRef} variant="ghost" onClick={dismissEditRecord} disabled={recordBusy}>
                Volver
              </Button>
              <Button key="confirmar" variant="danger-solid" onClick={() => void removeRecord()} disabled={recordBusy}>
                Eliminar valor
              </Button>
            </>
          ) : (
            <>
              <Button
                key="eliminar"
                variant="danger"
                className="mt-4 sm:mt-0"
                onClick={() => {
                  setRecordError(null);
                  setConfirmingDelete(true);
                }}
                disabled={recordBusy}
              >
                Eliminar valor
              </Button>
              <div key="acciones" className="flex flex-col-reverse gap-3 sm:flex-row">
                <Button variant="ghost" onClick={closeEditRecord} disabled={recordBusy}>
                  Cancelar
                </Button>
                <Button ref={saveRef} variant="primary" onClick={() => void saveRecord()} disabled={recordBusy}>
                  Guardar
                </Button>
              </div>
            </>
          )
        }
      >
        {confirmingDelete ? (
          <p className="text-base text-text-secondary">
            Valor actual: <span className="tabular-nums text-text">{editingRecord?.value.toLocaleString()}</span>
          </p>
        ) : (
          <TextField label="Valor" type="number" value={editValue} onChange={(e) => setEditValue(e.target.value)} autoFocus />
        )}
      </FormDialog>
    </AppLayout>
  );
}
