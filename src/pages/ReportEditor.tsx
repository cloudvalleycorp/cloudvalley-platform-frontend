import { track } from "@/lib/analytics";
import { redirectToLogin } from "@/lib/navigation";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useRef, useState } from "react";
import { useUrlState } from "@/hooks/useUrlState";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { PageTitle } from "@/components/PageHeader";
import { PageHeader } from "@/components/PageHeader";
import { BackLink } from "@/components/BackLink";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { useAuth } from "@/contexts/AuthContext";
import { useCanPublish } from "@/hooks/useCanPublish";
import { useReadOnly } from "@/hooks/useReadOnly";
import { useMemberPermissions } from "@/hooks/useMemberPermissions";
import { ActionLink, Badge, Button, Card, CardMessage, IconButton, Skeleton, SkeletonGroup, Switch, TextField } from "@/components/ds";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { ReportSectionView } from "@/components/metrics/ReportSectionView";
import { UnitGroupCharts } from "@/components/metrics/UnitGroupCharts";
import { SectionNotesField } from "@/components/metrics/SectionNotesField";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { MetricInfoSheet, type MetricHistoryPoint } from "@/components/metrics/MetricInfoSheet";
import { ReportAnalyticsSheet } from "@/components/metrics/ReportAnalyticsSheet";
import { PlatformAgentPanel } from "@/components/ai/PlatformAgentPanel";
import { handleMembershipError } from "@/lib/membership";
import { LIST_FINANCIAL_METRICS_URL, LIST_FINANCIAL_RECORDS_URL, type FinancialMetricDef } from "@/lib/financialData";
import { LIST_CONNECTIONS_URL, type Connection } from "@/lib/connections";
import { buildEntriesFromRecords, periodKey, prevMonth, toPeriodString, periodRange, parsePeriodString, MONTH_LABELS } from "@/lib/metricPeriod";
import { toMetricDef, type MetricDef } from "@/lib/metrics";
import { currenciesFromRecordMeta, isWithoutCurrency, type ValueCurrencies } from "@/lib/valueCurrency";
import { evalFormula, FORMULA_SYNTAX } from "@/lib/formulaEngine";
import { useRawFieldValues } from "@/hooks/useRawFieldValues";
import { useMetricReportData } from "@/hooks/useMetricReportData";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";
import { useStartup } from "@/hooks/useStartup";
import { buildHistoryPeriodStrs, isQueryBasedMetric, resolveReportBlock } from "@/lib/reportBlockResolver";
import type { ReportPdfSection } from "@/lib/reportPdf";
import { exportReportPdf, loadLogoDataUrl, openPdfTab, showReportPdf, PDF_FAILED_MESSAGE, PDF_LOGO_SUPPORTED_BY_BACKEND } from "@/lib/reportPdfExport";
import { buildLivePdfSections, exportablePdfSections, hasPdfContent, pdfPeriodLabels, reportUsesRawFields } from "@/lib/reportPdfSections";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { formatChangePercent, roundsToNoChange, lastCompletePeriod } from "@/lib/variation";
import { formatCardValue } from "@/lib/reportCardValue";
import { NOT_APPLICABLE_HELP, NOT_APPLICABLE_LABEL } from "@/lib/metricApplicability";
import {
  GET_FINANCIAL_REPORT_URL,
  UPDATE_FINANCIAL_REPORT_URL,
  SHARE_FINANCIAL_REPORT_URL,
  UNSHARE_FINANCIAL_REPORT_URL,
  LIST_FINANCIAL_REPORT_SHARES_URL,
  PUBLISH_FINANCIAL_REPORT_URL,
  DEFAULT_SHARE_MODE,
  SHARE_MODE_LABEL,
  type PublishReportResponse,
  type ReportSection,
  type ReportShare,
  type ShareMode,
} from "@/lib/financialReports";
import { ShareModeField } from "@/components/reporting/ShareModeField";
import { toast } from "sonner";
import { AlertTriangle, MoreHorizontal, Plus, Eye, Pencil, Share2, FileText, Download, BarChart3, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import iconStyles from "@/styles/icon.module.css";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function formatSavedPeriod(period: string): string {
  const { y, m } = parsePeriodString(period);
  return `${MONTH_LABELS[m - 1]} ${y}`;
}

// Meses en minúscula para el texto del mockup ("frente a marzo", "Sin dato en abril").
const MONTHS_LOWER_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// Controles de una métrica en el editor: un solo menú por tarjeta (mockup: la
// tarjeta muestra solo sus datos). Vive fuera de ReportEditor para no remontarse
// en cada render.
// Meses abreviados del eje X: los seis períodos que usa la serie de cada KPI.
function chartMonthsFor(period: { month: number; year: number }): string[] {
  return buildHistoryPeriodStrs(period).map((p) => MONTHS_LOWER_ES[Number(p.slice(5, 7)) - 1].slice(0, 3));
}

function MetricCardMenu({
  label,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  label: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="absolute right-2 top-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton size="sm" variant="ghost" label={`Opciones de ${label}`} icon={<MoreHorizontal aria-hidden="true" />} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={!canMoveUp} onSelect={onMoveUp}>
            Mover arriba
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canMoveDown} onSelect={onMoveDown}>
            Mover abajo
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="gap-2 text-danger focus:text-danger" onSelect={onRemove}>
            <Trash2 className={iconStyles.icon} aria-hidden="true" /> Quitar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// D69/D72: el servidor devuelve 403 a quien no tiene permiso de enviar al fondo; se dice quién puede hacerlo.
const SEND_FORBIDDEN_MESSAGE = "No tienes permiso para enviar reportes al fondo. Pídele a quien administra tu startup que lo haga.";

export default function ReportEditor() {
  const { reportId } = useParams<{ reportId: string }>();
  const { user, loading, role, company_id, is_owner } = useAuth();
  const { canPublish, resolved: publishResolved } = useCanPublish();
  // Solo para decidir qué botón ofrecer en los vacíos; la autoridad es el servidor.
  const readOnly = useReadOnly();
  const { permissions: memberPerms } = useMemberPermissions(company_id ?? null, role === "user" && !is_owner);
  const canLoadValues = !readOnly.readOnly && (!!is_owner || memberPerms?.edit_values === true);
  const whoLoads = readOnly.explanation ?? "Los carga el dueño de tu startup o un miembro con permiso para editar valores.";
  const sendCardRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Vista en la URL (?modo, ?periodo, ?analitica): el enlace reproduce la vista.
  const [searchParams, setSearchParams] = useSearchParams();
  const urlPeriod = searchParams.get("period");
  const urlPeriodValid = urlPeriod && /^\d{4}-(0[1-9]|1[0-2])$/.test(urlPeriod) ? urlPeriod : null;
  // Modo en la URL (useUrlState): recargar o compartir el enlace conserva el modo; Atrás vuelve al modo anterior.
  const [modoUrl, setModoUrl] = useUrlState<"edit" | "preview">("mode", "edit", { allowed: ["edit", "preview"] });
  const mode: "edit" | "preview" = modoUrl;
  // Quien no es owner nunca ve el toggle Editar/Vista previa (gateado abajo),
  // así que sin esto "mode" se quedaba en "edit" para siempre y esa persona
  // jamás veía los valores reales de las métricas, solo sus nombres.
  const effectiveMode = is_owner ? mode : "preview";
  const [loadingReport, setLoadingReport] = useState(true);
  // Solo un 404 es "no se encontró". Cualquier otro fallo del reporte es un error de carga con reintento
  // (status null = red) y los datos auxiliares que fallaron se avisan en vez de ignorarse.
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<{ status: number | null } | null>(null);
  const [failedParts, setFailedParts] = useState<string[]>([]);
  useUnauthorizedRedirect(loadError?.status);
  const [name, setName] = useState("");
  const [sections, setSections] = useState<ReportSection[]>([]);
  // Sección que está en modo "Renombrar" (título y subtítulo editables).
  const [renamingSection, setRenamingSection] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [openInfo, setOpenInfo] = useState<MetricDef | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const exportingRef = useRef(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(searchParams.get("analytics") === "1");
  const [confirmRemoveSection, setConfirmRemoveSection] = useState<number | null>(null);
  // Última versión guardada (o recién cargada) — permite avisar antes de
  // cerrar la pestaña con cambios sin guardar, sin depender de un flag
  // "dirty" que haya que mantener sincronizado a mano en cada handler.
  const savedSnapshotRef = useRef<string>("");
  // Hay cambios sin guardar solo si el reporte llegó a cargarse (snapshot no vacío): una pantalla en error o sin cargar no los tiene.
  const hasUnsavedChanges = (n: string, sec: unknown) =>
    savedSnapshotRef.current !== "" && JSON.stringify({ name: n, sections: sec }) !== savedSnapshotRef.current;
  // Versiones (contrato 2026-10): la última publicada, si el borrador cambió
  // después, y el updated_at que se manda en cada guardado para detectar 409.
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const reportUpdatedAtRef = useRef<string | null>(null);

  const [metrics, setMetrics] = useState<MetricDef[]>([]);
  const [entries, setEntries] = useState<Record<string, Record<string, number>>>({});
  const [currencies, setCurrencies] = useState<ValueCurrencies>({});
  const metricById = useMemo(() => Object.fromEntries(metrics.map((m) => [m.id, m])), [metrics]);

  const [connections, setConnections] = useState<Connection[]>([]);
  const [shares, setShares] = useState<ReportShare[]>([]);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [unshareTarget, setUnshareTarget] = useState<Connection | null>(null);
  // D55: modo con el que se comparte a un fondo nuevo. Siempre al día viene preseleccionado.
  const [newShareMode, setNewShareMode] = useState<ShareMode>(DEFAULT_SHARE_MODE);
  // Fondos a los que hay que reenviar "Como lo enviaste" apenas se publique la versión nueva que lo permite.
  const pendingFixedRef = useRef<Set<string>>(new Set());

  // Período fijado en el reporte (null = legacy, sin período definido). `period`
  // es solo el período que se está previsualizando; por defecto arranca en el
  // guardado y el founder puede explorar otros sin tocar lo guardado.
  const [savedPeriod, setSavedPeriod] = useState<string | null>(null);
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [period, setPeriod] = useState(() => {
    if (urlPeriodValid) {
      const [y, m] = urlPeriodValid.split("-").map(Number);
      return { month: m, year: y };
    }
    // Sin período en la URL ni guardado en el reporte: el último mes cerrado (el guardado lo pisa al cargar).
    const { y, m } = parsePeriodString(lastCompletePeriod());
    return { month: m, year: y };
  });
  // Atrás/adelante cambia la URL sin remontar el componente: la vista tiene que
  // seguir a la URL, no al revés.
  const analiticaParam = searchParams.get("analytics");
  useEffect(() => {
    setAnalyticsOpen(analiticaParam === "1");
  }, [analiticaParam]);
  useEffect(() => {
    if (!urlPeriodValid) return;
    const [y, m] = urlPeriodValid.split("-").map(Number);
    setPeriod({ month: m, year: y });
  }, [urlPeriodValid]);
  // Cambiar de modo agrega entrada al historial (Atrás vuelve al modo anterior);
  // período y panel reemplazan la entrada, como pide la regla de deep links.
  const changeMode = (next: "edit" | "preview") => {
    setModoUrl(next);
  };
  const changeAnalytics = (open: boolean) => {
    setAnalyticsOpen(open);
    const params = new URLSearchParams(searchParams);
    if (open) params.set("analytics", "1");
    else params.delete("analytics");
    setSearchParams(params, { replace: true });
  };
  const changePeriod = (next: { month: number; year: number }) => {
    setPeriod(next);
    const params = new URLSearchParams(searchParams);
    params.set("period", toPeriodString(next.month, next.year));
    setSearchParams(params, { replace: true });
  };
  const periodInitializedFor = useRef<string | null>(null);
  // 24 meses de margen sobre el período elegido en la preview, para que
  // SUMLAST/AVGLAST/YTD sigan calculando — cambiar de período refetchea.
  const recordsRange = useMemo(() => periodRange(period, 24), [period]);

  // report: "replace" pisa nombre y secciones con lo del servidor (carga inicial, Guardar, Reintentar);
  // "keepDraft" refresca el estado del servidor (updated_at, versión, período) sin tocar lo que se está escribiendo;
  // "skip" solo vuelve a pedir métricas, valores y fondos (cambio del mes en Vista previa).
  const loadReport = async (opts: { showLoading: boolean; report?: "replace" | "keepDraft" | "skip" }) => {
    const reportMode = opts.report ?? "replace";
    if (!reportId || !company_id) return;
    if (opts.showLoading) {
      setLoadingReport(true);
      setLoadError(null);
      setNotFound(false);
    }
    try {
      const qs = `?company_id=${encodeURIComponent(company_id)}`;
      const [reportRes, metricsRes, recordsRes, connectionsRes, sharesRes] = await Promise.all([
        fetch(`${GET_FINANCIAL_REPORT_URL}?report_id=${encodeURIComponent(reportId)}`, { credentials: "include" }),
        fetch(`${LIST_FINANCIAL_METRICS_URL}${qs}`, { credentials: "include" }),
        fetch(`${LIST_FINANCIAL_RECORDS_URL}${qs}&from=${recordsRange.from}&to=${recordsRange.to}`, { credentials: "include" }),
        fetch(LIST_CONNECTIONS_URL, { credentials: "include" }),
        // list-financial-report-shares responde 403 a quien no es dueño: solo el dueño lo pide.
        is_owner ? fetch(`${LIST_FINANCIAL_REPORT_SHARES_URL}${qs}`, { credentials: "include" }) : Promise.resolve(null),
      ]);
      if (reportRes.status === 404) {
        setNotFound(true);
        return;
      }
      const unauthorized = [reportRes, metricsRes, recordsRes, connectionsRes, sharesRes].some((r) => r?.status === 401);
      if (unauthorized) {
        setLoadError({ status: 401 });
        return;
      }
      if (!reportRes.ok) {
        // 500, 403, etc.: no es "no encontrado". Con el reporte ya abierto no se lo pisa, se avisa.
        if (opts.showLoading) setLoadError({ status: reportRes.status });
        else toast.error("No pudimos actualizar el reporte. Prueba de nuevo.");
        return;
      }
      const failed: string[] = [];
      if (reportMode !== "skip") {
        const data = await reportRes.json();
        const loadedName = data.name ?? "";
        const loadedSections = Array.isArray(data.sections) ? data.sections : [];
        if (reportMode === "replace") {
          setName(loadedName);
          setSections(loadedSections);
          savedSnapshotRef.current = JSON.stringify({ name: loadedName, sections: loadedSections });
        }
        const loadedPeriod: string | null = data.period ?? null;
        setSavedPeriod(loadedPeriod);
        reportUpdatedAtRef.current = data.updated_at ?? null;
        setPublishedVersion(data.published_version ?? null);
        setHasUnpublishedChanges(data.has_unpublished_changes === true);
        // Solo en la primera carga de este reporte: si no, cada cambio del
        // selector (que refetchea) volvería a pisar el período que se está
        // mirando.
        if (periodInitializedFor.current !== reportId) {
          periodInitializedFor.current = reportId;
          // Con ?period= en la URL, esa vista gana sobre el período guardado.
          if (loadedPeriod && !urlPeriodValid) {
            const { y, m } = parsePeriodString(loadedPeriod);
            setPeriod({ month: m, year: y });
          }
        }
      }
      let mappedMetrics: MetricDef[] = [];
      if (metricsRes.ok) {
        const data = await metricsRes.json();
        const defs: FinancialMetricDef[] = Array.isArray(data?.metrics) ? data.metrics : [];
        // list-metrics no filtra las métricas soft-deleted (active: false) —
        // bug de backend reportado 2026-08-09, se filtra acá para que no
        // aparezcan como opción para agregar a una sección.
        mappedMetrics = defs.filter((d) => d.active !== false).map(toMetricDef);
        setMetrics(mappedMetrics);
      } else {
        failed.push("las métricas");
      }
      if (recordsRes.ok) {
        const data = await recordsRes.json();
        const records: Record<string, unknown>[] = Array.isArray(data?.records) ? data.records : [];
        setEntries(buildEntriesFromRecords(mappedMetrics, records));
        setCurrencies(currenciesFromRecordMeta(data?.record_meta));
      } else {
        failed.push("los valores cargados");
      }
      if (connectionsRes.ok) {
        const data = await connectionsRes.json();
        const list: Connection[] = Array.isArray(data?.connections) ? data.connections : [];
        setConnections(list.filter((c) => c.status === "connected"));
      } else if (connectionsRes.status !== 403) {
        // 403 = el rol no tiene conexiones: no es una falla.
        failed.push("los fondos conectados");
      }
      if (sharesRes) {
        if (sharesRes.ok) {
          const data = await sharesRes.json();
          setShares(Array.isArray(data?.shares) ? data.shares : []);
        } else if (sharesRes.status !== 403) {
          failed.push("con quién has compartido el reporte");
        }
      }
      setFailedParts(failed);
    } catch {
      if (opts.showLoading) setLoadError({ status: null });
      else toast.error("No pudimos actualizar el reporte. Prueba de nuevo.");
    } finally {
      if (opts.showLoading) setLoadingReport(false);
    }
  };

  // Un miembro con permiso de enviar no pidió los shares en la carga inicial (se sabía recién después):
  // los pide en cuanto se confirma el permiso. Un 403 no es falla: queda sin la lista.
  useEffect(() => {
    if (is_owner || !canPublish || !company_id || !reportId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${LIST_FINANCIAL_REPORT_SHARES_URL}?company_id=${encodeURIComponent(company_id)}`, { credentials: "include" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setShares(Array.isArray(data?.shares) ? data.shares : []);
      } catch {
        // sin la lista no se afirma nada sobre con quién se compartió
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [is_owner, canPublish, company_id, reportId]);

  useEffect(() => {
    loadReport({ showLoading: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId, company_id]);

  // Cambiar el mes de la Vista previa solo vuelve a pedir los valores: no recarga el reporte
  // ni descarta lo que se escribió sin guardar (AUD-533). La primera carga ya trae su rango.
  const lastRangeKey = useRef<string | null>(null);
  useEffect(() => {
    const key = `${recordsRange.from}|${recordsRange.to}`;
    const previous = lastRangeKey.current;
    lastRangeKey.current = key;
    if (previous === null || previous === key || periodInitializedFor.current !== reportId) return;
    loadReport({ showLoading: false, report: "skip" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordsRange.from, recordsRange.to]);

  // Salir de la pantalla por un enlace de la app con cambios sin guardar pide confirmación (AUD-534).
  // La app usa BrowserRouter (sin data router), así que useBlocker no está disponible: se intercepta el clic
  // en enlaces internos. Atrás/Adelante del navegador y cerrar la pestaña los cubre solo beforeunload.
  const [pendingLeave, setPendingLeave] = useState<string | null>(null);
  useEffect(() => {
    if (!is_owner) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!hasUnsavedChanges(name, sections)) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingLeave(url.pathname + url.search + url.hash);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [is_owner, name, sections]);

  // Solo el owner puede editar (todo lo demás queda gateado a is_owner más
  // abajo) — nunca había ningún aviso de cambios sin guardar, se podía
  // editar/compartir y cerrar la pestaña sin darse cuenta.
  useEffect(() => {
    if (!is_owner) return;
    const handler = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges(name, sections)) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [is_owner, name, sections]);

  // ---- Preview data (mismo cálculo que InvestorCompany.tsx) ----
  const allCalcDefs = useMemo(() => metrics.filter((m) => m.metric_type === "calculated"), [metrics]);
  const { inputsForPeriod, currentInputs, prevInputs, prev, historyInputs, formulaHistory, baseRawFieldPeriods } =
    useMetricReportData({ metrics, entries, period });

  // Ver Metrics.tsx: misma idea, una sola resolución deduplicada de
  // FIELDSUM/etc. para toda la pantalla (mes actual + anterior para la
  // preview, últimos 12 meses para el panel de info).
  const allFormulas = useMemo(() => allCalcDefs.map((d) => d.formula_expression), [allCalcDefs]);
  const { valuesByPeriod: rawFieldValuesByPeriod, loading: rawFieldsLoading, failure: rawFieldsFailure } = useRawFieldValues(company_id, baseRawFieldPeriods, allFormulas);
  // Formato de numeración de la startup: el PDF imprime los números como se ven en la plataforma (ADR-0056).
  const { settings: companySettings, isLoading: settingsLoading } = useCompanySettings();

  // Valores de las métricas query-based del reporte para el PDF: la vista en
  // pantalla los pide por sección (ReportSectionView); acá una sola vez para todo.
  const { startup } = useStartup();
  const pdfQueryMetricIds = useMemo(
    () =>
      sections
        .flatMap((s) => s.blocks.map((b) => metricById[b.metric_id]))
        .filter((d): d is MetricDef => !!d && isQueryBasedMetric(d))
        .map((d) => d.id),
    [sections, metricById]
  );
  const pdfEvalRange = useMemo(() => periodRange(period, 5), [period.month, period.year]);
  const { values: pdfEvaluatedValues, loading: pdfEvaluating, error: pdfEvaluatedError } = useEvaluatedMetrics(
    company_id,
    pdfQueryMetricIds,
    pdfQueryMetricIds.length > 0 ? { period_from: pdfEvalRange.from, period_to: pdfEvalRange.to } : null
  );

  const infoHistory = useMemo<MetricHistoryPoint[]>(() => {
    if (!openInfo) return [];
    const out: MetricHistoryPoint[] = [];
    const now = new Date();
    let m = now.getMonth() + 1;
    let y = now.getFullYear();
    for (let i = 0; i < 12; i++) {
      let v: number | null = null;
      if (openInfo.metric_type === "input" && openInfo.input_key) {
        const raw = entries[openInfo.id]?.[periodKey(m, y)];
        if (raw !== undefined) v = raw;
      } else if (openInfo.metric_type === "calculated" && openInfo.formula_expression) {
        v = evalFormula(
          openInfo.formula_expression,
          inputsForPeriod(m, y),
          [],
          allCalcDefs,
          rawFieldValuesByPeriod[toPeriodString(m, y)] ?? {}
        );
      }
      if (v !== null && v !== undefined) out.unshift({ year: y, month: m, value: v });
      const p = prevMonth(m, y);
      m = p.m;
      y = p.y;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openInfo, entries, rawFieldValuesByPeriod]);

  // ---- Edit actions ----
  const addSection = () => setSections((s) => [...s, { title: "Nueva sección", subtitle: null, blocks: [] }]);
  const removeSection = (i: number) => setSections((s) => s.filter((_, idx) => idx !== i));
  const moveSection = (i: number, dir: -1 | 1) => {
    setSections((s) => {
      const next = [...s];
      const j = i + dir;
      if (j < 0 || j >= next.length) return s;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };
  const updateSection = (i: number, patch: Partial<ReportSection>) => {
    setSections((s) => s.map((sec, idx) => (idx === i ? { ...sec, ...patch } : sec)));
  };
  const addBlock = (sectionIndex: number, metricId: string) => {
    setSections((s) =>
      s.map((sec, idx) => {
        if (idx !== sectionIndex) return sec;
        if (sec.blocks.some((b) => b.metric_id === metricId)) return sec;
        return { ...sec, blocks: [...sec.blocks, { metric_id: metricId }] };
      })
    );
  };
  const removeBlock = (sectionIndex: number, blockIndex: number) => {
    setSections((s) =>
      s.map((sec, idx) => (idx === sectionIndex ? { ...sec, blocks: sec.blocks.filter((_, bi) => bi !== blockIndex) } : sec))
    );
  };
  const moveBlock = (sectionIndex: number, blockIndex: number, dir: -1 | 1) => {
    setSections((s) =>
      s.map((sec, idx) => {
        if (idx !== sectionIndex) return sec;
        const next = [...sec.blocks];
        const j = blockIndex + dir;
        if (j < 0 || j >= next.length) return sec;
        [next[blockIndex], next[j]] = [next[j], next[blockIndex]];
        return { ...sec, blocks: next };
      })
    );
  };

  // Arma las secciones del PDF con el mismo resolver que la vista en pantalla,
  // sobre el período que se está mirando (que en este punto es el fijado).
  // Una entrada por sección (los gráficos las usan por índice); las vacías se quitan al exportar.
  const buildPdfSections = (): ReportPdfSection[] =>
    buildLivePdfSections({
      sections,
      metricById,
      period,
      currentInputs,
      prevInputs,
      historyInputs,
      formulaHistory,
      calcDefs: allCalcDefs,
      rawFieldValuesByPeriod,
      evaluatedValues: pdfEvaluatedValues,
      currencies,
    });

  // Cambios respecto de la última versión guardada. Se recalcula en cada render
  // porque name/sections son estado; el snapshot es una ref.
  const isDirty = hasUnsavedChanges(name, sections);

  const handleExportPdf = async () => {
    // Mientras se calculan las métricas, o si el cálculo falló, el PDF diría "Sin dato" de algo que sí existe.
    if (!reportId || exportingRef.current || pdfCalculating || pdfDataFailed) return;
    if (savedPeriod == null) {
      toast.error("Fija el período del reporte antes de exportar el PDF.");
      return;
    }
    const viewing = toPeriodString(period.month, period.year);
    if (viewing !== savedPeriod) {
      const saved = parsePeriodString(savedPeriod);
      toast.error(`Muestra el reporte en ${MONTH_LABELS[saved.m - 1]} ${saved.y} para exportarlo.`);
      return;
    }
    exportingRef.current = true;
    const pdfTab = openPdfTab();
    // Con cambios sin guardar o sin publicar, el PDF no es la versión publicada: se rotula "Borrador", no "Versión N".
    const notPublishedAsIs = hasUnsavedChanges(name, sections) || hasUnpublishedChanges;
    try {
      if (hasUnsavedChanges(name, sections)) {
        // Con cambios sin guardar se guarda primero: el PDF sale de lo que se ve.
        // Si el guardado falla (save avisa con su propio toast), no se exporta.
        await save();
        if (hasUnsavedChanges(name, sections)) {
          pdfTab?.close();
          return;
        }
      }
      setExportingPdf(true);
      const { buildReportPdfHtml } = await import("@/lib/reportPdf");
      const html = buildReportPdfHtml({
        reportName: name,
        companyName: startup?.name ?? "",
        logoDataUrl: PDF_LOGO_SUPPORTED_BY_BACKEND ? await loadLogoDataUrl(startup?.logo_url) : null,
        ...pdfPeriodLabels(period),
        generatedLabel: new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }),
        version: notPublishedAsIs ? null : publishedVersion,
        numberFormat: companySettings?.number_format ?? null,
        sections: exportablePdfSections(buildPdfSections()),
      });
      const result = await exportReportPdf(reportId, html);
      if (result.ok === false) {
        pdfTab?.close();
        if (result.status === 401) redirectToLogin();
        else toast.error(result.message);
        return;
      }
      showReportPdf(result.downloadUrl, pdfTab);
    } catch {
      // Un fallo armando el documento tampoco puede quedar en silencio.
      pdfTab?.close();
      toast.error(PDF_FAILED_MESSAGE);
    } finally {
      exportingRef.current = false;
      setExportingPdf(false);
    }
  };

  const previewedPeriod = toPeriodString(period.month, period.year);
  const periodDiffersFromSaved = savedPeriod !== null && previewedPeriod !== savedPeriod;

  const savePeriod = async () => {
    if (!reportId) return;
    setSavingPeriod(true);
    try {
      const res = await fetch(UPDATE_FINANCIAL_REPORT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: reportId, period: previewedPeriod }),
      });
      if (await handleMembershipError(res)) return;
      if (!res.ok) {
        toast.error("No se pudo fijar el período");
        return;
      }
      setSavedPeriod(previewedPeriod);
      // El guardado cambió el updated_at del servidor: sin traerlo, el próximo Guardar daría un 409 falso (AUD-532).
      // keepDraft no toca lo que se está escribiendo.
      await loadReport({ showLoading: false, report: "keepDraft" });
      toast.success(`El reporte ahora muestra ${MONTH_LABELS[period.month - 1]} ${period.year}`);
    } catch {
      toast.error("No se pudo fijar el período");
    } finally {
      setSavingPeriod(false);
    }
  };

  const save = async () => {
    if (!reportId) return;
    if (!name.trim()) {
      toast.error("El reporte necesita un nombre");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(UPDATE_FINANCIAL_REPORT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_id: reportId,
          name: name.trim(),
          // Cada sección va con su notes explícito: sin ese campo el backend pierde la nota.
          sections: sections.map((section) => ({ ...section, notes: section.notes ?? null })),
          // Si alguien más guardó después de que cargamos, el servidor responde 409
          // y no pisa nada. Compatibilidad: sin valor, se guarda igual.
          expected_updated_at: reportUpdatedAtRef.current ?? undefined,
        }),
      });
      // El 409 va antes de handleMembershipError: ese helper trata cualquier
      // status que no sea 400/401/403 como "Error inesperado".
      if (res.status === 409) {
        // No recargamos: eso pisaría lo que la persona está escribiendo.
        toast.error("Otra persona cambió este reporte hace poco. Tus cambios siguen aquí: recarga para ver la versión nueva y vuelve a aplicarlos.");
        return;
      }
      if (await handleMembershipError(res)) return;
      if (!res.ok) throw new Error("save_failed");
      savedSnapshotRef.current = JSON.stringify({ name: name.trim(), sections });
      // Traemos el updated_at nuevo para la próxima guardada y el estado de versión.
      await loadReport({ showLoading: false });
      toast.success("Reporte guardado");
    } catch {
      toast.error("No pudimos guardar el reporte. Revisa tu conexión y prueba de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  // Métricas de entrada que hoy no tienen valor en el período del reporte. Las
  // calculadas no entran acá: su resolución vive en ReportSectionView.
  // Una métrica repetida en dos secciones del mismo reporte cuenta una sola vez (y es un solo dato para cargar).
  const missingInputs = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; name: string }[] = [];
    for (const sec of sections) {
      for (const b of sec.blocks) {
        const d = metricById[b.metric_id];
        if (!d || seen.has(d.id)) continue;
        if (d.metric_type === "input" && !!d.input_key && currentInputs[d.input_key] === undefined) {
          seen.add(d.id);
          out.push({ id: d.id, name: d.name });
        }
      }
    }
    return out;
  }, [sections, metricById, currentInputs]);
  const nextVersion = (publishedVersion ?? 0) + 1;

  const publish = async () => {
    if (!reportId) return;
    // El snapshot sale del borrador guardado: si hay cambios sin guardar, no publicamos.
    if (hasUnsavedChanges(name, sections)) {
      toast.error("Guarda los cambios antes de publicar.");
      return;
    }
    setPublishing(true);
    try {
      const res = await fetch(PUBLISH_FINANCIAL_REPORT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: reportId }),
      });
      if (res.status === 403) {
        toast.error(SEND_FORBIDDEN_MESSAGE);
        return;
      }
      if (res.status === 400) {
        toast.error("Fija un período antes de publicar. Lo puedes hacer desde el aviso de arriba.");
        return;
      }
      if (await handleMembershipError(res)) return;
      if (res.status === 409 || res.status === 500) {
        const body = await res.clone().json().catch(() => null);
        if (body?.code === "report_changed") {
          toast.error("El reporte cambió mientras se publicaba. Recarga y prueba de nuevo.");
          return;
        }
        if (body?.code === "snapshot_failed") {
          toast.error("No pudimos calcular los números para enviar. No se publicó nada. Prueba de nuevo en unos minutos.");
          return;
        }
      }
      if (!res.ok) throw new Error("publish_failed");
      const data = (await res.json()) as PublishReportResponse;
      setPublishedVersion(data.version);
      setHasUnpublishedChanges(false);
      setPublishOpen(false);
      toast.success(`Publicado v${data.version}.`);
      const pending = [...pendingFixedRef.current];
      pendingFixedRef.current = new Set();
      for (const connectionId of pending) await postShare(connectionId, "fixed", data.version);
    } catch {
      toast.error("No pudimos publicar el reporte. Revisa tu conexión y prueba de nuevo.");
    } finally {
      setPublishing(false);
    }
  };

  const isShared = (connectionId: string) => shares.some((s) => s.connection_id === connectionId && s.report_id === reportId);
  const shareOf = (connectionId: string) => shares.find((s) => s.connection_id === connectionId && s.report_id === reportId);
  // D55: si ningún share trae mode ni mode_chosen, el backend no declara soporte y se comparte como siempre. Con la
  // lista vacía no hay evidencia en contra y se ofrece el selector.
  const modeSupported = shares.length === 0 || shares.some((s) => s.mode !== undefined || s.mode_chosen !== undefined);
  const counterpartOf = (connectionId: string) => connections.find((c) => c.connection_id === connectionId)?.counterpart_name ?? "el fondo";

  // Un POST a share-financial-report. Devuelve true solo si el servidor lo confirmó.
  const postShare = async (connectionId: string, mode: ShareMode | undefined, version: number | undefined): Promise<boolean> => {
    if (!reportId) return false;
    const fund = counterpartOf(connectionId);
    setSharingId(connectionId);
    try {
      const res = await fetch(SHARE_FINANCIAL_REPORT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_id: reportId,
          connection_id: connectionId,
          ...(version !== undefined ? { version } : {}),
          ...(mode ? { mode } : {}),
        }),
      });
      if (res.status === 403) {
        toast.error(SEND_FORBIDDEN_MESSAGE);
        return false;
      }
      // Códigos estables del backend (contrato 2026-10 y D55), antes del helper genérico.
      if (res.status === 400 || res.status === 409) {
        const body = await res.clone().json().catch(() => null);
        if (body?.code === "no_published_version") {
          toast.error("Publica el reporte antes de compartirlo. El fondo ve la última versión publicada.");
          return false;
        }
        if (body?.code === "snapshot_required") {
          pendingFixedRef.current.add(connectionId);
          setPublishOpen(true);
          toast.error(`Para mostrarle a ${fund} los números tal cual están hoy, primero publica una versión nueva.`);
          return false;
        }
        if (body?.code === "invalid_mode") {
          toast.error("No se pudo elegir ese modo. Recarga la página y prueba de nuevo.");
          return false;
        }
      }
      if (await handleMembershipError(res)) return false;
      if (!res.ok) {
        toast.error(`No se pudo compartir el reporte con ${fund}.`);
        return false;
      }
      const data = await res.json().catch(() => null);
      const confirmed: Partial<ReportShare> = {
        ...(data?.mode === "live" || data?.mode === "fixed" ? { mode: data.mode as ShareMode } : {}),
        ...(typeof data?.mode_chosen === "boolean" ? { mode_chosen: data.mode_chosen } : {}),
        ...(data?.version_id !== undefined ? { version_id: data.version_id } : {}),
        snapshot_missing: false,
      };
      setShares((list) => {
        const without = list.filter((sh) => !(sh.connection_id === connectionId && sh.report_id === reportId));
        return [...without, { report_id: reportId, report_name: name, connection_id: connectionId, counterpart_name: fund, ...confirmed }];
      });
      const shown = confirmed.mode ? ` (${SHARE_MODE_LABEL[confirmed.mode]})` : "";
      track("report_shared");
      toast.success(`Compartido con ${fund}${shown}`);
      return true;
    } catch {
      toast.error("No se pudo actualizar el compartido");
      return false;
    } finally {
      setSharingId(null);
    }
  };

  const toggleShare = async (connection: Connection, next: boolean) => {
    if (!reportId) return;
    if (!next) {
      setSharingId(connection.connection_id);
      try {
        const res = await fetch(UNSHARE_FINANCIAL_REPORT_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ report_id: reportId, connection_id: connection.connection_id }),
        });
        if (res.status === 403) {
          toast.error(SEND_FORBIDDEN_MESSAGE);
          return;
        }
        if (await handleMembershipError(res)) return;
        if (!res.ok) {
          toast.error("No se pudo dejar de compartir el reporte.");
          return;
        }
        pendingFixedRef.current.delete(connection.connection_id);
        setShares((s) => s.filter((sh) => !(sh.connection_id === connection.connection_id && sh.report_id === reportId)));
        toast.success(`Ya no se comparte con ${connection.counterpart_name}. El fondo deja de verlo. Lo que ya vio o descargó no se puede borrar.`);
      } catch {
        toast.error("No se pudo actualizar el compartido");
      } finally {
        setSharingId(null);
      }
      return;
    }
    // Compartir fija la última versión publicada: el fondo ve esa versión,
    // nunca el borrador. Sin versión publicada no hay nada que compartir.
    if (publishedVersion == null) {
      toast.error("Publica el reporte antes de compartirlo. El fondo ve la última versión publicada.");
      return;
    }
    await postShare(connection.connection_id, modeSupported ? newShareMode : undefined, publishedVersion);
  };

  // Cambiar el modo de un share activo (solo el dueño ve este panel; el servidor valida igual).
  const changeShareMode = async (connectionId: string, mode: ShareMode) => {
    // Hacia "Como lo enviaste" se manda la última versión publicada; hacia "Siempre al día" el share conserva la suya.
    if (mode === "fixed" && publishedVersion == null) {
      toast.error("Publica el reporte antes de compartirlo. El fondo ve la última versión publicada.");
      return;
    }
    await postShare(connectionId, mode, mode === "fixed" ? (publishedVersion ?? undefined) : undefined);
  };

  const publishForShare = (connectionId: string) => {
    pendingFixedRef.current.add(connectionId);
    setPublishOpen(true);
  };

  // Valores de cada métrica del reporte para las tarjetas del editor, con el mismo
  // resolver que la vista y el PDF.
  const viewCurrentStr = toPeriodString(period.month, period.year);
  const viewPrevMonth = prevMonth(period.month, period.year);
  const viewPrevStr = toPeriodString(viewPrevMonth.m, viewPrevMonth.y);
  const viewHistoryStrs = buildHistoryPeriodStrs(period);
  const viewRawCurrent = rawFieldValuesByPeriod[viewCurrentStr] ?? {};
  const viewRawPrev = rawFieldValuesByPeriod[viewPrevStr] ?? {};
  const blockView = (def: MetricDef) =>
    resolveReportBlock({
      def,
      currentInputs,
      prevInputs,
      historyInputs,
      formulaHistory,
      calcDefs: allCalcDefs,
      rawFieldValues: viewRawCurrent,
      prevRawFieldValues: viewRawPrev,
      evaluatedByPeriod: pdfEvaluatedValues[def.id],
      evaluating: false,
      currentPeriodStr: viewCurrentStr,
      prevPeriodStr: viewPrevStr,
      historyPeriodStrs: viewHistoryStrs,
    });
  const monthName = MONTHS_LOWER_ES[period.month - 1];
  const prevMonthName = MONTHS_LOWER_ES[viewPrevMonth.m - 1];
  // Un reporte sin métricas no puede decir que todas tienen valor.
  const hasMetrics = sections.some((s) => s.blocks.length > 0);
  const metricsFailed = failedParts.includes("las métricas");
  const valuesFailed = failedParts.includes("los valores cargados");
  // Calculando: el botón queda deshabilitado y dice "Calculando…". Si el cálculo falla, el PDF queda bloqueado con un
  // mensaje: imprimiría "Sin dato" de algo que sí existe.
  const pdfCalculating = !!rawFieldsLoading || !!pdfEvaluating || settingsLoading;
  const pdfDataFailed = !!pdfEvaluatedError || (!!rawFieldsFailure && reportUsesRawFields(sections, metricById, allCalcDefs));
  // Sin contenido saldría vacío.
  const pdfBlockedReason =
    metricsFailed || valuesFailed
      ? "No pudimos cargar todos los datos. Usa Reintentar para exportar el PDF."
      : pdfDataFailed
        ? "No pudimos calcular algunas métricas. Recarga la página para exportar el PDF."
        : hasPdfContent(sections, metricById)
        ? null
        : !is_owner
          ? "Para exportar el PDF, quien administra tu startup tiene que agregar una sección con métricas o una nota."
          : sections.length === 0
            ? "Agrega una sección para exportar el PDF."
            : "Agrega una métrica o una nota a una sección para exportar el PDF.";
  const loadValueUrl = (metricId?: string) =>
    `/metrics?tab=explorer&period=${viewCurrentStr}${metricId ? `&load=${encodeURIComponent(metricId)}` : ""}`;

  // Qué decir y qué ofrecer en una métrica sin valor, según el tipo y quién mira.
  const missingValueNote = (def: MetricDef) => {
    if (valuesFailed) return <span>No pudimos cargar este valor. Usa Reintentar, arriba.</span>;
    const calculated = def.metric_type === "calculated";
    return (
      <span className="flex flex-col items-start gap-2">
        <span>
          Sin dato en {monthName}.{" "}
          {calculated ? "Se calcula con otros valores y falta alguno." : "Aquí verás su valor del mes, que el fondo lee como Sin dato hasta que se cargue."}
          {!canLoadValues && ` ${whoLoads}`}
        </span>
        {canLoadValues && (
          <Button size="sm" onClick={() => navigate(loadValueUrl(calculated ? undefined : def.id))}>
            {calculated ? "Cargar métricas" : "Cargar dato"}
          </Button>
        )}
      </span>
    );
  };

  const goToSend = () => {
    changeAnalytics(false);
    // Después de que el panel se cierra y devuelve el foco.
    window.setTimeout(() => {
      sendCardRef.current?.scrollIntoView({ block: "start" });
      sendCardRef.current?.focus({ preventScroll: true });
    }, 350);
  };

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;
  if (!company_id) return <Navigate to="/reporting" replace />;

  return (
    <AppLayout onAssistantOpen={() => setAssistantOpen(true)} assistantOpen={assistantOpen} onAssistantClose={() => setAssistantOpen(false)}>
      <div className="page-container space-y-6">
        <nav className="text-xs text-text-secondary" aria-label="Migas de pan">
          <ActionLink asChild>
            <Link to="/reporting">Reporting</Link>
          </ActionLink>{" "}
          / <span className="text-text">{name || "Reporte"}</span>
        </nav>

        {loadingReport ? (
          <LoadingState />
        ) : notFound ? (
          <EmptyState
            icon={FileText}
            title="No se encontró el reporte."
            description="Puede que se haya eliminado o que el enlace ya no sea válido. En Reporting están los reportes disponibles."
            action={{ label: "Ver reportes", onClick: () => navigate("/reporting") }}
          />
        ) : loadError ? (
          loadError.status === 401 ? null : (
            <LoadError what="el reporte" status={loadError.status} onRetry={() => loadReport({ showLoading: true })} />
          )
        ) : (
          <>
            {failedParts.length > 0 && (
              <CardMessage tone="error" onRetry={() => loadReport({ showLoading: false })}>
                No pudimos cargar {failedParts.join(", ")}. Lo que ves puede estar incompleto.
              </CardMessage>
            )}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <PageTitle>{name || "Reporte"}</PageTitle>
                <Badge variant={publishedVersion == null ? "neutral" : hasUnpublishedChanges ? "warning" : "success"} className="shrink-0">
                  {publishedVersion == null ? "Borrador" : hasUnpublishedChanges ? "Cambios sin publicar" : `Publicado v${publishedVersion}`}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {is_owner && (
                  <div role="group" aria-label="Modo del reporte" className="flex items-center gap-2">
                    <Button
                      variant={mode === "edit" ? "secondary" : "ghost"}
                      onClick={() => changeMode("edit")}
                      aria-pressed={mode === "edit"}
                      icon={<Pencil aria-hidden="true" />}
                    >
                      Editar
                    </Button>
                    <Button
                      variant={mode === "preview" ? "secondary" : "ghost"}
                      onClick={() => changeMode("preview")}
                      aria-pressed={mode === "preview"}
                      icon={<Eye aria-hidden="true" />}
                    >
                      Vista previa
                    </Button>
                  </div>
                )}
                {effectiveMode === "preview" && <PeriodSelect period={period} onChange={changePeriod} />}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {is_owner && effectiveMode === "edit" && (
                <Button onClick={save} disabled={saving}>
                  {saving ? "Guardando…" : "Guardar borrador"}
                </Button>
              )}
              {is_owner && effectiveMode === "edit" && isDirty && !saving && (
                <span className="text-xs text-text-secondary">Cambios sin guardar</span>
              )}
              <Button
                onClick={handleExportPdf}
                variant="secondary"
                disabled={exportingPdf || pdfCalculating || !!pdfBlockedReason}
                aria-describedby={pdfBlockedReason ? "pdf-no-disponible" : undefined}
                icon={<Download aria-hidden="true" />}
              >
                {exportingPdf ? "Generando…" : pdfCalculating ? "Calculando…" : isDirty ? "Guardar y exportar PDF" : "Exportar PDF"}
              </Button>
              {is_owner && (
                <Button variant="ghost" onClick={() => changeAnalytics(true)} icon={<BarChart3 aria-hidden="true" />}>
                  Actividad
                </Button>
              )}
            </div>

            {pdfBlockedReason && (
              <p id="pdf-no-disponible" className="text-xs text-text-secondary">{pdfBlockedReason}</p>
            )}

            {saving && (
              <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-text-secondary">
                <span aria-hidden="true" className="h-3 w-3 animate-spin rounded-full border-2 border-border border-t-text" />
                <span>Guardando…</span>
              </div>
            )}

            <ConfirmationDialog
              open={publishOpen}
              onOpenChange={setPublishOpen}
              title={`Publicar versión ${nextVersion}`}
              description={
                <>
                  Los fondos con acceso van a ver la versión {nextVersion} con los números de este momento.
                  {missingInputs.length > 0
                    ? <> Estos datos todavía no tienen valor y se van a ver como "Sin dato": <span className="text-text font-medium">{missingInputs.map((m) => m.name).join(", ")}</span>.</>
                    : hasMetrics ? " Todas las métricas tienen valor." : " El reporte todavía no tiene métricas: el fondo no verá ningún número."}
                </>
              }
              confirmLabel={publishing ? "Publicando…" : `Publicar versión ${nextVersion}`}
              busy={publishing}
              onConfirm={publish}
            />

            {savedPeriod === null && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border-strong bg-warning-subtle px-4 py-3 text-base">
                <span className="flex items-center gap-2 text-text">
                  <AlertTriangle className={cn(iconStyles.icon, "text-warning")} aria-hidden="true" />
                  Este reporte no tiene período definido. Elige el mes que quieres mostrar y fíjalo.
                </span>
                {/* Sin período no se puede publicar: aquí esta es la única primary de la pantalla. */}
                <Button variant="primary" onClick={savePeriod} disabled={savingPeriod}>
                  {savingPeriod ? "Fijando…" : `Fijar ${MONTH_LABELS[period.month - 1]} ${period.year}`}
                </Button>
              </div>
            )}
            {periodDiffersFromSaved && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border-strong bg-warning-subtle px-4 py-3 text-base">
                <span className="flex items-center gap-2 text-text">
                  <AlertTriangle className={cn(iconStyles.icon, "text-warning")} aria-hidden="true" />
                  <span>
                    Estás viendo {MONTH_LABELS[period.month - 1]} {period.year}. El reporte está fijado a{" "}
                    {formatSavedPeriod(savedPeriod)}.
                  </span>
                </span>
                <Button onClick={savePeriod} disabled={savingPeriod}>
                  {savingPeriod ? "Fijando…" : `Usar ${MONTH_LABELS[period.month - 1]} ${period.year} en el reporte`}
                </Button>
              </div>
            )}

            {effectiveMode === "preview" ? (
              sections.length === 0 ? (
                <Card>
                  <EmptyState
                    bordered={false}
                    icon={FileText}
                    title="Este reporte todavía no tiene secciones."
                    description={`Aquí verás el reporte como lo lee el fondo. Para eso necesita al menos una sección con métricas.${is_owner ? "" : " Las agrega quien administra tu startup."}`}
                    action={is_owner ? { label: "Editar reporte", onClick: () => changeMode("edit") } : undefined}
                  />
                </Card>
              ) : (
                <div className="space-y-8">
                  {sections.map((section, i) => (
                    <div key={i} className="space-y-4">
                    <ReportSectionView
                      section={section}
                      metricById={metricById}
                      currentInputs={currentInputs}
                      prevInputs={prevInputs}
                      historyInputs={historyInputs}
                      formulaHistory={formulaHistory}
                      calcDefs={allCalcDefs}
                      rawFieldValues={rawFieldValuesByPeriod[toPeriodString(period.month, period.year)] ?? {}}
                      prevRawFieldValues={rawFieldValuesByPeriod[toPeriodString(prev.m, prev.y)] ?? {}}
                      companyId={company_id}
                      period={period}
                      onInfo={setOpenInfo}
                      currencies={currencies}
                      emptyDescription={
                        is_owner
                          ? "Aquí verás las métricas que sumes, con los números que lee el fondo."
                          : "Aquí verás las métricas con los números que lee el fondo. Las suma quien administra tu startup."
                      }
                      emptyAction={is_owner ? { label: "Editar reporte", onClick: () => changeMode("edit") } : undefined}
                      missingMessageFor={missingValueNote}
                      numberFormat={companySettings?.number_format ?? null}
                      numberFormatLoading={settingsLoading}
                    />
                    {!valuesFailed && (
                      <UnitGroupCharts
                        series={(buildPdfSections()[i]?.blocks ?? []).map((b) => ({ name: b.name, unit: b.unit, spark: b.spark, current: b.current, notApplicable: b.notApplicable, notApplicableAt: b.notApplicableAt }))}
                        months={chartMonthsFor(period)}
                        emptyHint={canLoadValues ? undefined : whoLoads}
                        emptyAction={canLoadValues ? { label: "Cargar métricas", onClick: () => navigate(loadValueUrl()) } : undefined}
                        numberFormat={companySettings?.number_format ?? null}
                        numberFormatLoading={settingsLoading}
                      />
                    )}
                    </div>
                  ))}
                </div>
              )
            ) : (
              <>
                {is_owner && (
                  <TextField id="report-name" label="Nombre del reporte" value={name} onChange={(e) => setName(e.target.value)} className="sm:w-1/2 lg:w-1/3" />
                )}

                {missingInputs.length > 0 && (
                  <Card aria-labelledby="faltan-datos">
                    <div className="space-y-1">
                      <h2 id="faltan-datos" className="text-md font-medium text-text">
                        Para publicar {missingInputs.length === 1 ? "falta" : "faltan"} {missingInputs.length} {missingInputs.length === 1 ? "dato" : "datos"}
                      </h2>
                      <p className="text-xs text-text-secondary">
                        Puedes seguir editando y guardar el borrador cuando quieras. Los datos faltantes se ven como "Sin dato" en el reporte.
                      </p>
                    </div>
                    <ul className="flex flex-wrap gap-x-6 gap-y-4 text-base">
                      {missingInputs.map((m) => (
                        <li key={m.id} className="flex items-center gap-2">
                          <span>{m.name}</span>
                          <ActionLink asChild>
                            <button
                              type="button"
                              onClick={() => navigate(`/metrics?tab=explorer&period=${toPeriodString(period.month, period.year)}&load=${encodeURIComponent(m.id)}`)}
                            >
                              Cargar este dato
                            </button>
                          </ActionLink>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}

                <div className="space-y-8">
                  {sections.length === 0 && (
                    <Card>
                      <EmptyState
                        bordered={false}
                        icon={FileText}
                        title="Este reporte todavía no tiene secciones."
                        description="Aquí verás tus métricas ordenadas por sección, que es lo que lee el fondo."
                        action={is_owner ? { label: "Agregar sección", onClick: addSection } : undefined}
                      />
                    </Card>
                  )}

                  {sections.map((section, si) => (
                    <section key={si} className="space-y-3" aria-label={section.title || "Sección sin título"}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {renamingSection === si ? (
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                            <TextField
                              autoFocus
                              label="Título de la sección"
                              value={section.title ?? ""}
                              onChange={(e) => updateSection(si, { title: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") setRenamingSection(null);
                              }}
                              className="w-full sm:w-1/3"
                            />
                            <TextField
                              label="Subtítulo de la sección"
                              value={section.subtitle ?? ""}
                              onChange={(e) => updateSection(si, { subtitle: e.target.value || null })}
                              placeholder="Opcional"
                              className="w-full sm:w-1/3"
                            />
                            <Button variant="ghost" className="self-end" onClick={() => setRenamingSection(null)}>
                              Listo
                            </Button>
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <h2 className="text-md font-semibold text-text truncate">{section.title || "Sección sin título"}</h2>
                            {section.subtitle && <p className="text-xs text-text-secondary">{section.subtitle}</p>}
                          </div>
                        )}
                        <div className="flex items-center gap-3 shrink-0">
                          {renamingSection !== si && (
                            <Button size="sm" variant="ghost" onClick={() => setRenamingSection(si)}>
                              Renombrar sección
                            </Button>
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <IconButton
                                size="sm"
                                variant="ghost"
                                label={`Opciones de la sección ${si + 1}${section.title ? `: ${section.title}` : ""}`}
                                icon={<MoreHorizontal aria-hidden="true" />}
                              />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem disabled={si === 0} onSelect={() => moveSection(si, -1)}>
                                Mover arriba
                              </DropdownMenuItem>
                              <DropdownMenuItem disabled={si === sections.length - 1} onSelect={() => moveSection(si, 1)}>
                                Mover abajo
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="gap-2 text-danger focus:text-danger" onSelect={() => setConfirmRemoveSection(si)}>
                                <Trash2 className={iconStyles.icon} aria-hidden="true" /> Eliminar sección
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      {/* Un solo anuncio por grilla de tarjetas mientras carga el formato (ADR-0069); las tarjetas no anuncian. */}
                      {settingsLoading && section.blocks.length > 0 && (
                        <SkeletonGroup label="Cargando los valores de las métricas" className="sr-only">
                          {null}
                        </SkeletonGroup>
                      )}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {section.blocks.map((block, bi) => {
                          const def = metricById[block.metric_id];
                          const view = def ? blockView(def) : null;
                          const label = def?.name ?? block.metric_id;
                          const hasValue = view != null && view.current != null;
                          const controls = (
                            <MetricCardMenu
                              label={label}
                              canMoveUp={bi > 0}
                              canMoveDown={bi < section.blocks.length - 1}
                              onMoveUp={() => moveBlock(si, bi, -1)}
                              onMoveDown={() => moveBlock(si, bi, 1)}
                              onRemove={() => removeBlock(si, bi)}
                            />
                          );
                          if (view?.notApplicable) {
                            return (
                              <div key={bi} className="relative min-w-0">
                                <Card className="h-full" titleAs="h3" title={<span className="block truncate pr-8">{label}</span>}>
                                  <span className="text-md font-medium text-text-secondary">{NOT_APPLICABLE_LABEL}</span>
                                  <span className="text-base text-text-secondary">{NOT_APPLICABLE_HELP}</span>
                                </Card>
                                {controls}
                              </div>
                            );
                          }
                          return hasValue ? (
                            <div key={bi} className="relative min-w-0">
                              <Card className="h-full" titleAs="h3" title={<span className="block truncate pr-8">{label}</span>}>
                                {settingsLoading ? (
                                  <>
                                    <Skeleton variant="value" size="md" />
                                    {view.change != null && <Skeleton size="base" width="md" />}
                                  </>
                                ) : (
                                  <>
                                    <span className="font-display text-display-md font-normal leading-tight tracking-heading tabular-nums text-text">
                                      {formatCardValue(view.current, def?.unit ?? null, companySettings?.number_format ?? null, !!def && isWithoutCurrency(def, currencies, viewCurrentStr))}
                                    </span>
                                    {view.change != null && (
                                      <span className="text-base text-text-secondary">
                                        {roundsToNoChange(view.change)
                                          ? `Sin variación frente a ${prevMonthName}`
                                          : `${view.change > 0 ? "Sube" : "Baja"} ${formatChangePercent(view.change, companySettings?.number_format ?? null)}% frente a ${prevMonthName}`}
                                      </span>
                                    )}
                                  </>
                                )}
                              </Card>
                              {controls}
                            </div>
                          ) : (
                            <div key={bi} className="relative rounded-card border border-dashed border-border-strong px-6 py-4 text-base text-text-secondary">
                              <strong className="mb-2 block pr-8 font-medium text-text">{def ? label : "Métrica no disponible"}</strong>
                              {def
                                ? missingValueNote(def)
                                : metricsFailed
                                  ? "No pudimos cargar esta métrica. Usa Reintentar, arriba."
                                  : "Ya no está en tu lista de métricas, así que no muestra ningún valor. Puedes quitarla desde el menú de esta tarjeta."}
                              {controls}
                            </div>
                          );
                        })}
                      </div>

                      {section.blocks.length === 0 && !metricsFailed && metrics.length > 0 && (
                        <p className="text-base text-text-secondary">
                          Esta sección todavía no tiene métricas. Aquí verás cada una con su valor del mes, para contarle al fondo cómo vas. Elige la primera en el selector.
                        </p>
                      )}
                      {metricsFailed ? null : metrics.length === 0 ? (
                        <Card>
                          <EmptyState
                            bordered={false}
                            icon={BarChart3}
                            title="Todavía no hay métricas para sumar."
                            description="Aquí podrás elegir qué métricas ve el fondo en esta sección. Primero tienen que estar en Métricas."
                            action={{ label: "Ver métricas", onClick: () => navigate("/metrics?tab=explorer") }}
                          />
                        </Card>
                      ) : metrics.every((m) => section.blocks.some((b) => b.metric_id === m.id)) ? (
                        <p className="text-base text-text-secondary">Ya sumaste todas tus métricas a esta sección.</p>
                      ) : (
                        <Select value="" onValueChange={(metricId) => addBlock(si, metricId)}>
                          <SelectTrigger aria-label="Agregar métrica a esta sección">
                            <SelectValue placeholder="+ Agregar métrica a esta sección" />
                          </SelectTrigger>
                          <SelectContent>
                            {metrics
                              .filter((m) => !section.blocks.some((b) => b.metric_id === m.id))
                              .map((m) => (
                                <SelectItem key={m.id} value={m.id}>
                                  {m.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      )}
                      {!valuesFailed && (
                        <UnitGroupCharts
                          series={(buildPdfSections()[si]?.blocks ?? []).map((b) => ({ name: b.name, unit: b.unit, spark: b.spark, current: b.current, notApplicable: b.notApplicable, notApplicableAt: b.notApplicableAt }))}
                          months={chartMonthsFor(period)}
                          emptyHint={canLoadValues ? "Cárgalos desde las tarjetas de arriba." : whoLoads}
                          numberFormat={companySettings?.number_format ?? null}
                          numberFormatLoading={settingsLoading}
                        />
                      )}
                      <div className="border-t border-border pt-4">
                        <SectionNotesField
                          id={`nota-seccion-${si}`}
                          value={section.notes ?? null}
                          onChange={(notes) => updateSection(si, { notes })}
                        />
                      </div>
                    </section>
                  ))}
                </div>

                {/* Sin secciones, "Agregar sección" ya está en el vacío de arriba. */}
                {is_owner && sections.length > 0 && (
                  <footer className="flex flex-wrap items-center gap-4 border-t border-border pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button onClick={addSection} icon={<Plus aria-hidden="true" />}>
                        Agregar sección
                      </Button>
                    </div>
                  </footer>
                )}
              </>
            )}

            <div ref={sendCardRef} tabIndex={-1} className="focus:outline-none">
            <Card
              title={
                <span className="flex items-center gap-2">
                  <Share2 className={iconStyles.icon} aria-hidden="true" />
                  Enviar al fondo
                </span>
              }
            >
              {!publishResolved ? (
                <LoadingState variant="inline" />
              ) : !canPublish ? (
                <p className="text-base text-text-secondary" data-testid="send-blocked">
                  Desde aquí el reporte llega al fondo para que vea las métricas. Pídele a quien administra tu startup que lo envíe.
                </p>
              ) : (
                <>
                    {connections.length > 0 && modeSupported && (
                    <div className="mb-4 space-y-2">
                      <div>
                        <p className="text-base font-medium text-text">¿Qué ve el fondo?</p>
                        <p className="text-xs text-text-secondary">Para los fondos que compartas de ahora en adelante. A los que ya has compartido lo cambias en su fila.</p>
                      </div>
                      <ShareModeField value={newShareMode} onChange={setNewShareMode} disabled={sharingId !== null} label="Modo del reporte" />
                    </div>
                  )}
                  {connections.length > 0 && (
                    <p className="mb-2 text-xs text-text-secondary">
                      Si apagas un fondo, no se comparte más. El fondo deja de verlo. Lo que ya vio o descargó no se puede borrar.
                    </p>
                  )}
                  {failedParts.includes("los fondos conectados") ? (
                    <CardMessage tone="error" onRetry={() => loadReport({ showLoading: false })}>
                      No pudimos cargar los fondos conectados.
                    </CardMessage>
                  ) : connections.length === 0 ? (
                    // Un miembro puede recibir 403 en la lista de conexiones: no se afirma que no existan.
                    <EmptyState
                      bordered={false}
                      icon={Share2}
                      title={is_owner ? "Todavía no tienes conexiones activas con ningún fondo." : "No hay fondos para elegir."}
                      description={
                        is_owner
                          ? "Aquí elegirás con qué fondo compartir este reporte, para que vea tus métricas."
                          : "Aquí se elige qué fondo ve el reporte. Las conexiones las gestiona el dueño de tu startup."
                      }
                      action={is_owner ? { label: "Ver conexiones", onClick: () => navigate("/conexiones") } : undefined}
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {connections.map((c) => (
                        <div key={c.connection_id} className="py-4 space-y-3">
                          <div className="flex items-center justify-between gap-3">
                            <Switch
                              label={c.counterpart_name}
                              checked={isShared(c.connection_id)}
                              disabled={sharingId === c.connection_id}
                              onCheckedChange={(checked) => (checked ? toggleShare(c, true) : setUnshareTarget(c))}
                              aria-label={`Compartir con ${c.counterpart_name}`}
                            />
                            {sharingId === c.connection_id && (
                              <span role="status" className="text-xs text-text-secondary">Guardando…</span>
                            )}
                          </div>
                          {modeSupported && (() => {
                            const sh = shareOf(c.connection_id);
                            if (!sh) return null;
                            const busy = sharingId === c.connection_id;
                            const chosen = sh.mode_chosen !== false && !!sh.mode;
                            return (
                              <div className="space-y-2 text-base">
                                <p>
                                  <span className="text-text-secondary">Modo: </span>
                                  {chosen && sh.mode ? SHARE_MODE_LABEL[sh.mode] : "Sin modo elegido"}
                                </p>
                                {sh.mode === "fixed" && sh.snapshot_missing && (
                                  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-btn border border-border-strong bg-warning-subtle px-3 py-2">
                                    <span className="flex items-center gap-2 text-text">
                                      <AlertTriangle className={cn(iconStyles.icon, "text-warning")} aria-hidden="true" />
                                      Falta enviar una versión nueva para que el fondo lo vea
                                    </span>
                                    <Button size="sm" disabled={busy || publishing} onClick={() => publishForShare(c.connection_id)}>
                                      Publicar versión {nextVersion}
                                    </Button>
                                  </div>
                                )}
                                <div className="flex flex-wrap gap-3">
                                  {(["live", "fixed"] as ShareMode[])
                                    .filter((m) => !chosen || m !== sh.mode)
                                    .map((m) => (
                                      <Button
                                        key={m}
                                        size="sm"
                                        disabled={busy}
                                        onClick={() => changeShareMode(c.connection_id, m)}
                                        aria-label={`${chosen ? "Cambiar a" : "Elegir"} ${SHARE_MODE_LABEL[m]} para ${c.counterpart_name}`}
                                      >
                                        {chosen ? "Cambiar a" : "Elegir"} {SHARE_MODE_LABEL[m]}
                                      </Button>
                                    ))}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-4 flex flex-col items-start gap-2 border-t border-border pt-4">
                    <Button variant={savedPeriod === null ? "secondary" : "primary"} onClick={() => setPublishOpen(true)} disabled={publishing}>
                      Publicar versión {nextVersion}
                    </Button>
                    <span className="text-xs text-text-secondary">
                      {missingInputs.length > 0
                        ? `${missingInputs.length === 1 ? "Falta" : "Faltan"} ${missingInputs.length} ${missingInputs.length === 1 ? "dato" : "datos"} para publicar.`
                        : hasMetrics ? "Todas las métricas tienen valor." : "El reporte todavía no tiene métricas."}
                    </span>
                  </div>
                </>
              )}
            </Card>
            </div>
          </>
        )}
      </div>

      <ConfirmationDialog
        open={unshareTarget !== null}
        onOpenChange={(o) => !o && setUnshareTarget(null)}
        title={`¿Dejar de compartir con ${unshareTarget?.counterpart_name ?? "este fondo"}?`}
        description="El fondo deja de ver este reporte. Lo que ya vio o descargó no se puede borrar."
        confirmLabel="Dejar de compartir"
        variant="destructive"
        onConfirm={() => {
          const target = unshareTarget;
          setUnshareTarget(null);
          if (target) void toggleShare(target, false);
        }}
      />

      <ConfirmationDialog
        open={pendingLeave !== null}
        onOpenChange={(o) => !o && setPendingLeave(null)}
        title="¿Salir sin guardar?"
        description="Tienes cambios sin guardar en este reporte. Si sales ahora, se pierden."
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        variant="destructive"
        onConfirm={() => {
          const target = pendingLeave;
          setPendingLeave(null);
          if (target) {
            // El snapshot actual deja de contar como pendiente para que el aviso del navegador no se repita.
            savedSnapshotRef.current = JSON.stringify({ name, sections });
            navigate(target);
          }
        }}
      />

      <ConfirmationDialog
        open={confirmRemoveSection !== null}
        onOpenChange={(o) => !o && setConfirmRemoveSection(null)}
        title="¿Eliminar esta sección?"
        description={(() => {
          if (confirmRemoveSection === null) return "El cambio se guarda recién cuando presionas Guardar borrador.";
          const target = sections[confirmRemoveSection];
          if (!target || target.blocks.length === 0) return "El cambio se guarda recién cuando presionas Guardar borrador.";
          const label = target.title?.trim() ? `"${target.title}"` : "esta sección";
          return `Se borra ${label} con sus ${target.blocks.length} métrica${target.blocks.length === 1 ? "" : "s"}. El cambio se guarda recién cuando presionas Guardar borrador.`;
        })()}
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={() => {
          if (confirmRemoveSection !== null) removeSection(confirmRemoveSection);
          setConfirmRemoveSection(null);
        }}
      />

      <MetricInfoSheet
        metric={openInfo}
        onClose={() => setOpenInfo(null)}
        history={infoHistory}
        numberFormat={companySettings?.number_format ?? null}
        numberFormatLoading={settingsLoading}
      />

      <ReportAnalyticsSheet open={analyticsOpen} onOpenChange={changeAnalytics} companyId={company_id} reportId={reportId ?? null} connections={connections} published={publishedVersion != null} sharedCount={is_owner && !failedParts.includes("con quién has compartido el reporte") ? shares.filter((s) => s.report_id === reportId).length : null} onGoToSend={is_owner ? goToSend : undefined} />

      <PlatformAgentPanel
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        companyId={company_id}
        surface="report_editor"
        uiContext={{
          selectedMetricId: openInfo?.id ?? null,
          selectedCategoryId: null,
          selectedReportId: reportId ?? null,
          currentPeriodId: toPeriodString(period.month, period.year),
        }}
        formulaSyntax={FORMULA_SYNTAX}
        onAgentWrote={() => {
          // Con cambios sin guardar no recargamos: pisaría lo que la persona está escribiendo.
          // El próximo guardado manda expected_updated_at, así que el cambio del asistente
          // se detecta como conflicto (409) y nada se pisa en silencio.
          if (isDirty) {
            toast.info("El asistente actualizó este reporte. Tus cambios siguen aquí: recarga para ver la versión nueva.");
            return;
          }
          void loadReport({ showLoading: false });
        }}
      />
    </AppLayout>
  );
}
