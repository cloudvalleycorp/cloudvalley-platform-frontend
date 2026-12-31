import { openExternalUrl } from "@/lib/safeUrl";
import { backTargetFromState, redirectToLogin } from "@/lib/navigation";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useDocumentTitleFor } from "@/hooks/useDocumentTitleFor";
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Map, Download, Building2 } from "lucide-react";
import iconStyles from "@/styles/icon.module.css";
import { useAuth } from "@/contexts/AuthContext";
import { businessModelLabel } from "@/lib/orgTaxonomy";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Button, Card, CardRow, CardRows, StatTile, type StatDelta } from "@/components/ds";
import { StageBadge } from "@/components/StageBadge";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useConnectedCompanyMetrics, type ShareMode } from "@/hooks/useConnectedCompanyMetrics";
import { useSharedFinancialReports } from "@/hooks/useSharedFinancialReports";
import { SharedReportView } from "@/components/investor/SharedReportView";
import { useReportViewTracking } from "@/hooks/useReportViewTracking";
import { exportReportPdf, loadLogoDataUrl, openPdfTab, showReportPdf, PDF_FAILED_MESSAGE, PDF_LOGO_SUPPORTED_BY_BACKEND } from "@/lib/reportPdfExport";
import { buildLivePdfSections, buildSnapshotPdfSections, exportablePdfSections, hasPdfContent, pdfPeriodLabels, reportUsesRawFields } from "@/lib/reportPdfSections";
import { isQueryBasedMetric } from "@/lib/reportBlockResolver";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { FileText } from "lucide-react";
import { ReportSectionView } from "@/components/metrics/ReportSectionView";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { MetricInfoSheet, type MetricHistoryPoint } from "@/components/metrics/MetricInfoSheet";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DocumentRow } from "@/components/dataRoom/DocumentRow";
import { FolderRow } from "@/components/dataRoom/FolderRow";
import { DataRoomBreadcrumbTrail } from "@/components/dataRoom/DataRoomBreadcrumbTrail";
import { Folder as FolderIcon } from "lucide-react";
import { buildDataRoomTree, pathTo, findNode, ROOT_LEGACY_ID, type DataRoomTreeNode } from "@/lib/dataRoomTree";
import type { DataRoomFolder } from "@/lib/dataRoom";
import { type MetricDef } from "@/lib/metrics";
import { evalFormula } from "@/lib/formulaEngine";
import { percentChange } from "@/lib/metrics";
import { formatCardValue } from "@/lib/reportCardValue";
import { applicableValue, NOT_APPLICABLE_LABEL, NOT_APPLICABLE_SHORT, notApplicable } from "@/lib/metricApplicability";
import type { NumberFormat } from "@/lib/companySettings";
import { StartupDescriptionSection } from "@/components/profile/StartupDescriptionSection";
import { StartupProfileOverview } from "@/components/investor/StartupProfileOverview";
import { variationDelta, variationLabel } from "@/lib/variation";
import { isWithoutCurrency } from "@/lib/valueCurrency";
import { freshnessLabels } from "@/lib/shareFreshness";
import { reportOptionLabel, periodLabel, latestSharedPeriod } from "@/lib/sharedReportLabels";
import { periodKey, prevMonth, toPeriodString, periodRange, parsePeriodString, classifyMonthParam, oldestSelectableMonth, monthLongLabel, monthsBetween, MAX_SELECTABLE_MONTHS } from "@/lib/metricPeriod";
import { lastCompletePeriod } from "@/lib/variation";
import { Label } from "@/components/ui/label";
import { useRawFieldValues } from "@/hooks/useRawFieldValues";
import { useMetricReportData } from "@/hooks/useMetricReportData";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";
import { useSharedDocuments } from "@/hooks/useSharedDocuments";
import { useSharedRoadmap } from "@/hooks/useSharedRoadmap";
import { useDeleteStartupTask } from "@/hooks/useDeleteStartupTask";
import { useReopenTask } from "@/hooks/useReopenTask";
import { sortTasks } from "@/lib/tasks";
import { type RoadmapTask } from "@/lib/roadmap";
import { RoadmapTaskList } from "@/components/roadmap/RoadmapTaskList";
import { RoadmapTaskDetailSheet } from "@/components/roadmap/RoadmapTaskDetailSheet";
import { AddRoadmapTaskDialog } from "@/components/roadmap/AddRoadmapTaskDialog";
import { API_BASE_URL } from "@/lib/apiConfig";
import { useActivity } from "@/hooks/useActivity";
import { cn } from "@/lib/utils";
import { formatWhen } from "@/lib/recordHistory";

const GET_COMPANY_PROFILE_URL = `${API_BASE_URL}/get-company-profile`;

// Datos que se piden de la ficha: 60 meses hacia atrás desde hoy. El selector de Métricas llega a 36 meses; los otros 24 son el margen
// que necesitan SUMLAST, AVGLAST, YTD y formulaHistory (24 meses) para el mes más viejo elegible. Una sola carga y una sola clave de caché:
// cambiar de mes no vuelve a pedir nada.
const DATA_MONTHS_BACK = 60;
const FORMULA_MARGIN_MONTHS = 24;

type CompanyProfile = {
  company_id: string;
  name: string;
  industry: string | null;
  website: string | null;
  stage: "pre_seed" | "seed" | "series_a" | null;
  business_model: string | null;
  target_raise_usd: number | null;
  cohort_number: number | null;
  cohort_year: number | null;
  // `get-company-profile` ya los devuelve (F.1, D96): el sitio público es `website_url`; `website` es el campo legado.
  vertical: string | null;
  linkedin_url: string | null;
  website_url: string | null;
  // Mismo endpoint que ya usa useStartup.ts del lado founder — logo_url ya
  // viene en la respuesta real, este tipo simplemente no lo leía todavía
  // (Fase 6 del rediseño investor).
  logo_url: string | null;
};

type TabKey = "overview" | "metrics" | "updates" | "data-room" | "tasks" | "activity";
const TABS: { key: TabKey; label: string }[] = [
  { key: "overview", label: "Resumen" },
  { key: "metrics", label: "Métricas" },
  { key: "updates", label: "Updates" },
  { key: "data-room", label: "Data Room" },
  { key: "tasks", label: "Tareas" },
  { key: "activity", label: "Actividad" },
];

// Guardia de rol afuera del contenido: un perfil que no es fondo (startup o admin) no dispara los pedidos de datos del
// fondo, que siempre terminaban en 403 antes de mostrar la explicación (A-09).
export default function InvestorCompany() {
  const { user, loading, isOrgViewer } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (!isOrgViewer) return <WrongRoleScreen area="fund" />;
  return <InvestorCompanyContent />;
}

function InvestorCompanyContent() {
  const { company_id } = useParams<{ company_id: string }>();
  const { user, loading, isOrgViewer, fund_name, portfolio_company_ids, portfolio_company_names, user_id } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const now = useMemo(() => new Date(), []);
  const nowPeriod = useMemo(() => ({ month: now.getMonth() + 1, year: now.getFullYear() }), [now]);
  // INV-57: la pestaña del navegador lleva el nombre de la startup que ya trae la sesión; mientras no esté, queda el título genérico.
  const titleIdx = portfolio_company_ids.findIndex((id) => id === company_id);
  useDocumentTitleFor(titleIdx >= 0 ? portfolio_company_names[titleIdx] : null, company_id);
  const [searchParams, setSearchParams] = useSearchParams();
  // D68: ?tab=performance y ?tab=kpis (enlaces viejos) caen en la pestaña unificada.
  const rawTabParam = searchParams.get("tab");
  const legacyMetricsTab = rawTabParam === "performance" || rawTabParam === "kpis";
  const tab: TabKey = legacyMetricsTab ? "metrics" : (TABS.find((t) => t.key === rawTabParam)?.key ?? "overview");
  const setTab = (t: TabKey) => {
    const next = new URLSearchParams(searchParams);
    if (t === "overview") next.delete("tab");
    else next.set("tab", t);
    // Deep-links puntuales (?report=/?doc=) son de un solo uso — al cambiar
    // de tab a mano no tiene sentido arrastrarlos.
    next.delete("report");
    next.delete("doc");
    // Cambiar de pestaña agrega una entrada al historial (push): Atrás vuelve a la pestaña anterior.
    setSearchParams(next, { state: location.state });
  };
  const rawTab = rawTabParam;
  useEffect(() => {
    if (rawTab === "performance" || rawTab === "kpis") {
      toast.info("Performance y KPIs ahora están juntos en la pestaña Métricas.");
      const next = new URLSearchParams(searchParams);
      next.set("tab", "metrics");
      setSearchParams(next, { replace: true, state: location.state });
      return;
    }
    if (rawTab && !TABS.some((t) => t.key === rawTab)) toast.info(`No reconocemos la pestaña "${rawTab}". Mostramos el resumen.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTab]);
  const deepLinkReportId = searchParams.get("report");
  const deepLinkDocId = searchParams.get("doc");
  const warnedDocId = useRef<string | null>(null);

  const [rawProfile, setProfile] = useState<CompanyProfile | null>(null);
  const [status, setStatus] = useState<"loading" | "ok" | "forbidden" | "not_found" | "error">("loading");
  // Reintento real de la carga del perfil: sube la clave y el efecto vuelve a pedirlo.
  const [profileReloadKey, setProfileReloadKey] = useState(0);
  // get-company-profile puede traer `name` en null: se usa el nombre que ya trae la sesión (la ficha solo se abre desde el
  // portfolio). Sin ninguno de los dos, la pantalla dice que no pudo cargar el perfil en vez de romperse.
  const sessionName = titleIdx >= 0 ? portfolio_company_names[titleIdx] : null;
  const profile = useMemo<CompanyProfile | null>(
    () => (rawProfile ? { ...rawProfile, name: (typeof rawProfile.name === "string" ? rawProfile.name.trim() : "") || sessionName?.trim() || "" } : null),
    [rawProfile, sessionName]
  );

  useEffect(() => {
    if (!company_id) return;
    setStatus("loading");
    (async () => {
      try {
        const res = await fetch(`${GET_COMPANY_PROFILE_URL}?company_id=${encodeURIComponent(company_id)}`, {
          credentials: "include",
        });
        if (res.status === 401) {
          redirectToLogin();
          return;
        }
        if (res.status === 403) {
          setStatus("forbidden");
          return;
        }
        if (res.status === 404) {
          setStatus("not_found");
          return;
        }
        if (!res.ok) {
          setStatus("error");
          return;
        }
        const data = (await res.json()) as CompanyProfile | null;
        if (!data || typeof data !== "object") {
          setStatus("error");
          return;
        }
        setProfile(data);
        setStatus("ok");
      } catch {
        setStatus("error");
      }
    })();
  }, [company_id, profileReloadKey]);

  // Mes del update abierto en la pestaña Updates (selector del reporte legacy, update en vivo y PDF). No depende del mes de Métricas.
  const [updateMonth, setUpdateMonth] = useState(() => ({ month: now.getMonth() + 1, year: now.getFullYear() }));
  // Reintento real de la carga de Métricas: sube la clave de los pedidos de series y de campos de la fuente.
  const [reloadKey, setReloadKey] = useState(0);
  const [openInfo, setOpenInfo] = useState<MetricDef | null>(null);
  const [openRoadmapTask, setOpenRoadmapTask] = useState<RoadmapTask | null>(null);
  const [editingTask, setEditingTask] = useState<RoadmapTask | null>(null);
  const [cancelingTask, setCancelingTask] = useState<RoadmapTask | null>(null);
  const { deleteTask, deleting: cancelingSubmit } = useDeleteStartupTask();
  const { reopenTask } = useReopenTask();
  const [addingRequirement, setAddingRequirement] = useState(false);
  // Data Room: explorador con breadcrumbs (Fase 5 del rediseño investor) —
  // null = raíz, ROOT_LEGACY_ID = adentro del bucket "Sin categorizar",
  // cualquier otro string = una carpeta real. Se resetea al cambiar de
  // empresa para no dejar un estado de navegación colgado.
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  useEffect(() => {
    setCurrentFolderId(null);
  }, [company_id]);
  const shared = useSharedFinancialReports(company_id ?? null);
  // Rango fijo (no depende del mes elegido). Si un update es más viejo que lo que cubre, el rango llega hasta 24 meses antes de
  // ese update: su margen de fórmulas queda como antes de INV-21 y nunca baja a un acumulado con menos meses sin avisar.
  const metricsMonthsBack = useMemo(() => {
    let back = DATA_MONTHS_BACK;
    for (const r of shared.reports) {
      if (!r.period || !/^\d{4}-\d{1,2}$/.test(r.period)) continue;
      const { y, m } = parsePeriodString(r.period);
      back = Math.max(back, monthsBetween({ month: m, year: y }, nowPeriod) + FORMULA_MARGIN_MONTHS);
    }
    return back;
  }, [shared.reports, nowPeriod]);
  const metricsRange = useMemo(() => periodRange(nowPeriod, metricsMonthsBack), [nowPeriod, metricsMonthsBack]);
  const metrics = useConnectedCompanyMetrics(company_id ?? null, metricsRange, reloadKey);
  const sharedDocs = useSharedDocuments(company_id ?? null);
  useUnauthorizedRedirect(shared.errorStatus ?? sharedDocs.errorStatus);
  const roadmap = useSharedRoadmap(company_id ?? null);
  const { events: activityEvents, loading: activityLoading, isError: activityFailed, errorStatus: activityStatus, retry: retryActivity } = useActivity({ company_id: company_id ?? undefined, page_size: 15 });
  // list-shared-roadmap ya devuelve solo las tareas de este fondo (sin catálogo admin).
  const fundTasks = useMemo(() => sortTasks(roadmap.tasks), [roadmap.tasks]);

  // "No access" (403) is distinto de "la conexión está activa pero todavía
  // no se compartió nada" — solo se avisa una vez, en la transición.
  const noAccess = metrics.forbidden || shared.forbidden || sharedDocs.forbidden || roadmap.forbidden;
  const wasForbidden = useRef(false);
  useEffect(() => {
    if (noAccess && !wasForbidden.current) {
      toast.error("No tienes acceso a la información financiera de esta startup.");
    }
    wasForbidden.current = noAccess;
  }, [noAccess]);

  // Deep-link desde Tasks/Reporting/Overview (?report=<id>) — selecciona el
  // reporte puntual apenas la lista carga, en vez de quedarse en el primero.
  useEffect(() => {
    if (deepLinkReportId && shared.reports.some((r) => r.report_id === deepLinkReportId)) {
      shared.setSelectedId(deepLinkReportId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkReportId, shared.reports]);

  // Un update tiene período fijo: al abrirlo, la vista arranca en ese mes y no
  // en el mes actual. Se aplica una sola vez por reporte para que un refetch
  // no pise el período. Los reportes legacy (period null) quedan con el
  // selector manual de siempre.
  const periodSyncedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!shared.selectedId || shared.loadingDetail) return;
    if (periodSyncedFor.current === shared.selectedId) return;
    periodSyncedFor.current = shared.selectedId;
    if (shared.period) {
      const { y, m } = parsePeriodString(shared.period);
      setUpdateMonth({ month: m, year: y });
    }
  }, [shared.selectedId, shared.period, shared.loadingDetail]);

  // Analítica real de lectura (contrato 2026-09-11): manda open/heartbeat/
  // close mientras el visor del reporte (tab Updates) está abierto — el
  // estado "revisado" de list-reporting-status ahora se calcula solo del
  // lado backend a partir de esto (>=80% scroll y >=30s activos), reemplaza
  // el viejo markViewed + el toggle manual "Marcar revisado".
  useReportViewTracking(tab === "updates" ? (shared.selectedId ?? null) : null);

  const metricById = useMemo(() => Object.fromEntries(metrics.metrics.map((m) => [m.id, m])), [metrics.metrics]);
  const allCalcDefs = useMemo(() => metrics.metrics.filter((m) => m.metric_type === "calculated"), [metrics.metrics]);
  // Una sola lista: las estándar primero, después las propias. El servidor ya filtró lo publicado.
  const allMetrics = useMemo(
    () => [...metrics.metrics.filter((m) => m.metric_class === "standard"), ...metrics.metrics.filter((m) => m.metric_class !== "standard")],
    [metrics.metrics]
  );

  // Árbol real armado 100% desde folder_path (nunca list-document-folders,
  // ese endpoint sigue siendo founder/team-only a propósito) — reemplaza el
  // aplanado de groupSharedDocuments por navegación real con breadcrumbs.
  const { tree: dataRoomTree, docsByFolderId } = useMemo(() => buildDataRoomTree(sharedDocs.documents), [sharedDocs.documents]);
  const currentFolderNode = currentFolderId && currentFolderId !== ROOT_LEGACY_ID ? findNode(dataRoomTree, currentFolderId) : null;
  const dataRoomChildFolders: DataRoomTreeNode[] =
    currentFolderId === null ? dataRoomTree : currentFolderId === ROOT_LEGACY_ID ? [] : currentFolderNode?.children ?? [];
  const dataRoomDocs = currentFolderId ? docsByFolderId.get(currentFolderId) ?? [] : [];
  const dataRoomBreadcrumbPath: DataRoomTreeNode[] =
    currentFolderId === ROOT_LEGACY_ID
      ? [{ id: ROOT_LEGACY_ID, name: "Sin categorizar", children: [] }]
      : pathTo(dataRoomTree, currentFolderId);
  const uncategorizedCount = docsByFolderId.get(ROOT_LEGACY_ID)?.length ?? 0;

  // Deep-link desde Tasks/Overview (?doc=<document_id>) — navega directo a
  // la carpeta que contiene ese documento en vez de expandir un grupo
  // aplanado (ya no existe esa noción con el árbol real).
  useEffect(() => {
    if (!deepLinkDocId) return;
    // Mientras carga, o si la lista falló o no hay acceso, no se sabe si el documento existe: no se avisa.
    if (sharedDocs.loading || sharedDocs.isError || sharedDocs.forbidden) return;
    const doc = sharedDocs.documents.find((d) => d.id === deepLinkDocId);
    if (!doc) {
      if (warnedDocId.current !== deepLinkDocId) {
        warnedDocId.current = deepLinkDocId;
        toast.info("Ese documento ya no está compartido contigo o no existe.");
      }
      return;
    }
    const leafId = doc.folder_path && doc.folder_path.length > 0 ? doc.folder_path[doc.folder_path.length - 1].id : ROOT_LEGACY_ID;
    setCurrentFolderId(leafId);
  }, [deepLinkDocId, sharedDocs.documents, sharedDocs.loading, sharedDocs.isError, sharedDocs.forbidden]);

  // Mes de la pestaña Métricas: se DERIVA de la URL (?month=AAAA-MM válido) o, sin ella, del último mes con dato de las series
  // compartidas (sin contar los updates, para que abrir un update no cambie lo que se ve aquí), con tope en el mes en curso;
  // sin ningún dato, el último mes cerrado. Un ?month= ilegible, futuro o de hace más de 36 meses se ignora (la URL no se toca).
  const oldestMonth = useMemo(() => oldestSelectableMonth(now), [now]);
  const mesParam = searchParams.get("month");
  const mesKind = mesParam === null ? null : classifyMonthParam(mesParam, now, oldestMonth);
  const defaultMonthKey = useMemo(() => {
    const last = latestSharedPeriod(metrics.entries, []);
    if (last) {
      const { y, m } = parsePeriodString(last);
      if (monthsBetween({ month: m, year: y }, nowPeriod) >= 0) return last;
    }
    return lastCompletePeriod(now);
  }, [metrics.entries, nowPeriod, now]);
  const metricsMonthKey = mesKind === "ok" && mesParam ? mesParam : defaultMonthKey;
  const metricsMonth = useMemo(() => {
    const { y, m } = parsePeriodString(metricsMonthKey);
    return { month: m, year: y };
  }, [metricsMonthKey]);
  const defaultMonth = useMemo(() => {
    const { y, m } = parsePeriodString(defaultMonthKey);
    return { month: m, year: y };
  }, [defaultMonthKey]);
  const setMetricsMonth = (p: { month: number; year: number }) => {
    const next = new URLSearchParams(searchParams);
    next.set("month", `${p.year}-${String(p.month).padStart(2, "0")}`);
    // Elegir un mes es un filtro: reemplaza la entrada del historial (cambiar de pestaña sí agrega una).
    setSearchParams(next, { replace: true, state: location.state });
  };
  const monthNotice = (() => {
    const def = monthLongLabel(defaultMonth);
    if (mesKind === "invalid") return `Ese mes no es válido. Te mostramos ${def}.`;
    const asked = mesParam && /^\d{4}-\d{2}$/.test(mesParam) ? monthLongLabel({ month: Number(mesParam.slice(5)), year: Number(mesParam.slice(0, 4)) }) : "";
    if (mesKind === "future") return `El mes de ${asked} todavía no empezó. Te mostramos ${def}.`;
    if (mesKind === "too_old") return `Puedes ver hasta ${MAX_SELECTABLE_MONTHS} meses atrás. Te mostramos ${def}.`;
    return null;
  })();

  // Dos usos del mismo cálculo en memoria: el mes de Métricas (tarjetas) y el del update (update en vivo y PDF).
  const metricData = useMetricReportData({ metrics: metrics.metrics, entries: metrics.entries, period: metricsMonth });
  const updateData = useMetricReportData({ metrics: metrics.metrics, entries: metrics.entries, period: updateMonth });
  const { currentInputs, prevInputs, prev, historyInputs, formulaHistory } = updateData;
  const { inputsForPeriod } = metricData;

  // Ver Metrics.tsx: misma idea, una sola resolución deduplicada de FIELDSUM/etc. para toda la pantalla, con la unión
  // (sin repetidos y ordenada: la clave del hook depende del orden) de los períodos de ambos consumidores.
  const allFormulas = useMemo(() => allCalcDefs.map((d) => d.formula_expression), [allCalcDefs]);
  const rawPeriods = useMemo(
    () => Array.from(new Set([...metricData.baseRawFieldPeriods, ...updateData.baseRawFieldPeriods])).sort(),
    [metricData.baseRawFieldPeriods, updateData.baseRawFieldPeriods]
  );
  const { valuesByPeriod: rawFieldValuesByPeriod, loading: rawFieldsLoading, failure: rawFieldsFailure } = useRawFieldValues(company_id ?? null, rawPeriods, allFormulas, reloadKey);

  // Métricas calculadas nuevas (query-based) NO se resuelven con
  // evalFormula/formula_expression — ese camino solo sirve para métricas
  // viejas sin migrar. Backend confirmó (rediseño Investor 2026-08-23) que
  // evaluate-metrics ya soporta investor conectado; el único ajuste
  // pendiente era este hook, que hasta ahora nunca lo llamaba — sin esto,
  // una métrica calculada query-based se mostraba vacía/incorrecta acá,
  // aunque funcionara bien del lado founder (useEvaluatedMetrics). Se pide
  // solo current+prev período (lo que muestran las cards) — el detalle de
  // 12 meses (MetricInfoSheet) pide su propio rango, más abajo, solo cuando
  // está abierto, para no sobrecargar evaluate-metrics con datos que nadie
  // está mirando.
  const prevOfCurrent = prevMonth(metricsMonth.month, metricsMonth.year);
  const queryMetricIds = useMemo(
    () => metrics.metrics.filter((m) => m.metric_type === "calculated" && m.query).map((m) => m.id),
    [metrics.metrics]
  );
  const evaluated = useEvaluatedMetrics(
    company_id ?? null,
    queryMetricIds,
    queryMetricIds.length > 0
      ? { period_from: toPeriodString(prevOfCurrent.m, prevOfCurrent.y), period_to: toPeriodString(metricsMonth.month, metricsMonth.year) }
      : null
  );
  // infoHistory (detalle de cada métrica) sigue mirando los últimos 12 meses desde hoy, no el mes elegido (backlog).
  const elevenMonthsAgo = useMemo(() => {
    let m = now.getMonth() + 1;
    let y = now.getFullYear();
    for (let i = 0; i < 11; i++) {
      const p = prevMonth(m, y);
      m = p.m;
      y = p.y;
    }
    return { m, y };
  }, [now]);
  const evaluatedHistory = useEvaluatedMetrics(
    company_id ?? null,
    openInfo?.metric_type === "calculated" && openInfo.query ? [openInfo.id] : [],
    openInfo?.metric_type === "calculated" && openInfo.query
      ? { period_from: toPeriodString(elevenMonthsAgo.m, elevenMonthsAgo.y), period_to: toPeriodString(now.getMonth() + 1, now.getFullYear()) }
      : null
  );

  // Resuelve el valor de una métrica en un mes/año dado, misma lógica que
  // infoHistory más abajo — factoreado para reusar en las cards de
  // Performance/KPIs sin duplicar el switch input/calculated.
  const resolveValue = (m: MetricDef, month: number, year: number): number | null => {
    const p = toPeriodString(month, year);
    if (m.metric_type === "calculated" && m.query) {
      const fromCards = evaluated.values[m.id]?.[p];
      const fromHistory = evaluatedHistory.values[m.id]?.[p];
      return fromCards ?? fromHistory ?? null;
    }
    if (m.metric_type === "input" && m.input_key) {
      const raw = metrics.entries[m.id]?.[periodKey(month, year)];
      return raw !== undefined ? raw : null;
    }
    if (m.metric_type === "calculated" && m.formula_expression) {
      const v = evalFormula(
        m.formula_expression,
        inputsForPeriod(month, year),
        [],
        allCalcDefs,
        rawFieldValuesByPeriod[toPeriodString(month, year)] ?? {}
      );
      return v ?? null;
    }
    return null;
  };

  const infoHistory = useMemo<MetricHistoryPoint[]>(() => {
    if (!openInfo) return [];
    const out: MetricHistoryPoint[] = [];
    let m = now.getMonth() + 1;
    let y = now.getFullYear();
    for (let i = 0; i < 12; i++) {
      const v = resolveValue(openInfo, m, y);
      if (v !== null && v !== undefined) out.unshift({ year: y, month: m, value: v });
      const p = prevMonth(m, y);
      m = p.m;
      y = p.y;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openInfo, metrics.entries, rawFieldValuesByPeriod]);

  // Métricas de la grilla que se calculan con campos de la fuente (FIELD*): mientras esos valores llegan se muestran en carga, y si no
  // llegaron el error es de toda la pestaña (nunca "Sin dato" de un valor que no se pudo pedir).
  const rawBasedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const m of allMetrics) {
      if (m.metric_type !== "calculated" || m.query || !m.formula_expression) continue;
      if (reportUsesRawFields([{ title: "", subtitle: null, blocks: [{ metric_id: m.id }] }], metricById, allCalcDefs)) ids.add(m.id);
    }
    return ids;
  }, [allMetrics, metricById, allCalcDefs]);
  const metricsLoadError = !!metrics.loadFailed || !!evaluated.error || (!!rawFieldsFailure && rawBasedIds.size > 0);
  // Solo la lectura de series y definiciones (lo que alimenta "Último dato publicado" en el Resumen).
  const metricsReadFailed = !!metrics.loadFailed;
  const retryMetrics = () => {
    setReloadKey((k) => k + 1);
    evaluated.retry?.();
  };
  const metricTileState = (m: MetricDef): "ready" | "loading" => {
    if (m.metric_type === "calculated" && m.query) return evaluated.loading ? "loading" : "ready";
    if (rawBasedIds.has(m.id)) return rawFieldsLoading ? "loading" : "ready";
    return "ready";
  };
  // Opciones del selector: meses contiguos desde el primer mes con dato (series o updates) hasta el mes en curso (vivo o mixto)
  // o el último mes con dato (versión fija, D79), más el mes pedido por la URL; tope de 36. Sin ningún dato: lista por defecto.
  const monthOptions = useMemo<string[] | undefined>(() => {
    const idx = (y: number, m: number) => y * 12 + (m - 1);
    const found: number[] = [];
    const add = (p: string) => {
      if (!/^\d{4}-\d{1,2}$/.test(p)) return;
      const { y, m } = parsePeriodString(p);
      if (m >= 1 && m <= 12) found.push(idx(y, m));
    };
    for (const series of Object.values(metrics.entries)) for (const [p, v] of Object.entries(series ?? {})) if (typeof v === "number" && Number.isFinite(v)) add(p);
    for (const r of shared.reports) if (r.period) add(r.period);
    if (found.length === 0) return undefined;
    const nowIdx = idx(nowPeriod.year, nowPeriod.month);
    const first = Math.min(...found);
    const end = metrics.shareMode === "fixed" ? Math.min(Math.max(...found), nowIdx) : nowIdx;
    const requested = mesKind === "ok" && mesParam ? idx(Number(mesParam.slice(0, 4)), Number(mesParam.slice(5))) : null;
    const set = new Set<number>();
    for (let i = Math.max(first, end - (MAX_SELECTABLE_MONTHS - 1)); i <= end; i++) set.add(i);
    if (requested !== null) set.add(requested);
    const list = Array.from(set).sort((a, b) => a - b);
    while (list.length > MAX_SELECTABLE_MONTHS) {
      const drop = list[0] === requested ? 1 : 0;
      list.splice(drop, 1);
    }
    return list.reverse().map((i) => `${Math.floor(i / 12)}-${(i % 12) + 1}`);
  }, [metrics.entries, metrics.shareMode, shared.reports, nowPeriod, mesKind, mesParam]);
  // El período del update elegido sale del listado (ya cargado), no del detalle.
  const updatePeriod = shared.period ?? shared.reports.find((r) => r.report_id === shared.selectedId)?.period ?? null;
  const updateLinkMonth = (() => {
    if (!updatePeriod || !/^\d{4}-\d{1,2}$/.test(updatePeriod)) return null;
    const { y, m } = parsePeriodString(updatePeriod);
    return m >= 1 && m <= 12 ? { month: m, year: y } : null;
  })();
  const goToMetricsOfUpdate = () => {
    if (!updateLinkMonth) return;
    const { year: y, month: m } = updateLinkMonth;
    const next = new URLSearchParams(searchParams);
    next.set("tab", "metrics");
    // Los períodos del servidor vienen como AAAA-M; la URL usa AAAA-MM.
    next.set("month", `${y}-${String(m).padStart(2, "0")}`);
    next.delete("report");
    next.delete("doc");
    // Push: Atrás vuelve al update.
    setSearchParams(next, { state: location.state });
  };

  // PDF del update: se arma acá con lo mismo que se ve en pantalla; el servidor solo autoriza y convierte el HTML.
  // En versión fija sale del values_snapshot enviado; en vivo, del mismo resolver que ReportSectionView.
  const pdfIsLive = shared.mode !== "fixed";
  const pdfQueryMetricIds = useMemo(
    () =>
      tab === "updates" && pdfIsLive
        ? Array.from(
            new Set(
              (shared.sections ?? [])
                .flatMap((s) => s.blocks.map((b) => metricById[b.metric_id]))
                .filter((d): d is MetricDef => !!d && isQueryBasedMetric(d))
                .map((d) => d.id)
            )
          )
        : [],
    [tab, pdfIsLive, shared.sections, metricById]
  );
  const pdfEvalRange = periodRange(updateMonth, 5);
  const pdfEvaluated = useEvaluatedMetrics(
    company_id ?? null,
    pdfQueryMetricIds,
    pdfQueryMetricIds.length > 0 ? { period_from: pdfEvalRange.from, period_to: pdfEvalRange.to } : null
  );
  const pdfCalculating = metrics.loading || (pdfIsLive && (!!rawFieldsLoading || !!pdfEvaluated.loading));
  // Métricas basadas en campos crudos (FIELD*) cuyo cálculo falló (403 incluido): no se imprimen como "Sin dato".
  const pdfRawFieldsFailed = pdfIsLive && !!rawFieldsFailure && reportUsesRawFields(shared.sections ?? [], metricById, allCalcDefs);
  const pdfDataFailed = !!metrics.loadFailed || (pdfIsLive && !!pdfEvaluated.error) || pdfRawFieldsFailed;
  const pdfHasContent = hasPdfContent(shared.sections ?? [], metricById);
  const pdfBlockedReason = pdfCalculating
    ? null
    : pdfRawFieldsFailed
      ? "No pudimos calcular las métricas que salen de campos de la fuente. El PDF diría Sin dato de valores que sí existen, así que no se exporta. Recarga la página para intentarlo de nuevo."
      : pdfDataFailed
        ? "No pudimos cargar todos los valores. Recarga la página para exportar el PDF."
        : !pdfHasContent
          ? "Este update no tiene métricas ni notas para exportar a PDF."
          : null;

  const [exportingPdf, setExportingPdf] = useState(false);
  const exportingRef = useRef(false);
  const handleExportPdf = async () => {
    const reportId = shared.selectedId;
    if (!reportId || !shared.sections || exportingRef.current || pdfCalculating || pdfDataFailed) return;
    exportingRef.current = true;
    setExportingPdf(true);
    const pdfTab = openPdfTab();
    try {
      const periodStr = pdfIsLive ? toPeriodString(updateMonth.month, updateMonth.year) : (shared.period ?? toPeriodString(updateMonth.month, updateMonth.year));
      const { y, m } = parsePeriodString(periodStr);
      const sections = pdfIsLive
        ? buildLivePdfSections({
            sections: shared.sections,
            metricById,
            period: updateMonth,
            currentInputs,
            prevInputs,
            historyInputs,
            formulaHistory,
            calcDefs: allCalcDefs,
            rawFieldValuesByPeriod,
            evaluatedValues: pdfEvaluated.values,
            currencies: metrics.currencies,
          })
        : buildSnapshotPdfSections({ sections: shared.sections, metricById, valuesSnapshot: shared.valuesSnapshot, periodStr });
      const summary = shared.reports.find((r) => r.report_id === reportId);
      const { buildReportPdfHtml } = await import("@/lib/reportPdf");
      const html = buildReportPdfHtml({
        reportName: shared.name ?? summary?.name ?? "Update",
        companyName: profile?.name ?? "",
        logoDataUrl: PDF_LOGO_SUPPORTED_BY_BACKEND ? await loadLogoDataUrl(profile?.logo_url) : null,
        ...pdfPeriodLabels({ month: m, year: y }),
        generatedLabel: new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }),
        // Con datos actualizados el PDF no es una versión: dice "Datos actualizados al <fecha>".
        version: pdfIsLive ? null : (shared.version ?? summary?.published_version ?? null),
        dataAsOfLabel: pdfIsLive ? new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }) : null,
        // El formato numérico es el de la startup. Si el servidor no lo manda, se lee como es (el de la plataforma).
        numberFormat: shared.numberFormat,
        sections: exportablePdfSections(sections),
      });
      const result = await exportReportPdf(reportId, html);
      if (result.ok === false) {
        pdfTab?.close();
        if (result.status === 401) redirectToLogin();
        else if (result.status) toast.error("Ya no tienes acceso a este update. Revisa el estado en Conexiones.");
        else toast.error(result.message);
        return;
      }
      showReportPdf(result.downloadUrl, pdfTab);
    } catch {
      pdfTab?.close();
      toast.error(PDF_FAILED_MESSAGE);
    } finally {
      exportingRef.current = false;
      setExportingPdf(false);
    }
  };

  // F.1: lo último que la startup le compartió al fondo.
  // Período más reciente entre las series compartidas y los updates publicados. Las claves de las series son "AAAA-M" sin cero:
  // comparar como texto daba "2026-9" > "2026-10" (septiembre como último dato con octubre ya cargado).
  const lastDataPeriod = useMemo(() => latestSharedPeriod(metrics.entries, shared.reports), [metrics.entries, shared.reports]);
  // El período del update elegido sale del listado (ya cargado), no del detalle: así el
  // chip no parpadea con el selector de mes mientras el detalle carga.
  // Con el listado cargado pero sin selección resuelta (la asigna un efecto) tampoco se pinta el selector de mes.
  const lastUpdateAt = useMemo(() => {
    let last: string | null = null;
    for (const r of shared.reports) if (r.published_at && (last === null || r.published_at > last)) last = r.published_at;
    return last;
  }, [shared.reports]);

  // A 390 px la pestaña activa puede quedar fuera de la vista (p. ej. ?tab=activity): se acerca al montar y al cambiar de pestaña.
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabsVisible = status === "ok" && !!profile?.name;
  useEffect(() => {
    if (!tabsVisible) return;
    const active = tabsRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [tab, tabsVisible]);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (!isOrgViewer) return <WrongRoleScreen area="fund" />;

  const back = backTargetFromState(location.state);
  const idx = portfolio_company_ids.findIndex((id) => id === company_id);
  const name = idx >= 0 ? portfolio_company_names[idx] : null;
  const profileUnreadable = status === "ok" && !profile?.name;
  const showProfile = status === "ok" && !!profile?.name;
  // Cada estado sin ficha (cargando, error, sin acceso, no encontrada, ajena) lleva su h1 con el nombre que ya trae la sesión.
  const stateTitle = name?.trim() || "Startup";

  return (
    <AppLayout>
      <div className="page-container">
        <BackLink to={back.to} label={back.label} className="mb-6" />
        {!showProfile && <PageHeader title={stateTitle} className="mb-6" />}
        {name === null ? (
          <EmptyState
            icon={Building2}
            title={`Esta startup no forma parte del portfolio de ${fund_name ?? "tu fondo"}.`}
            description="Solo ves las startups conectadas con tu fondo."
            secondaryAction={{ label: "Ir al portfolio", onClick: () => navigate("/portfolio") }}
          />
        ) : status === "loading" ? (
          <LoadingState variant="inline" />
        ) : status === "forbidden" ? (
          <EmptyState
            icon={Building2}
            title="Tu fondo no tiene una conexión activa con esta startup, por eso no puedes ver su perfil."
            description="Si crees que es un error, revisa el estado en Conexiones."
            secondaryAction={{ label: "Ir a Conexiones", onClick: () => navigate("/conexiones") }}
          />
        ) : status === "not_found" ? (
          <EmptyState
            icon={Building2}
            title="Startup no encontrada."
            description="Puede que el enlace sea viejo. Busca la startup en tu portfolio."
            secondaryAction={{ label: "Ir al portfolio", onClick: () => navigate("/portfolio") }}
          />
        ) : status === "error" || profileUnreadable ? (
          <LoadError what="el perfil de la startup" onRetry={() => setProfileReloadKey((k) => k + 1)} />
        ) : (
          profile && (
            <>
              <PageHeader
                title={
                  <span className="inline-flex items-center gap-3">
                    <Avatar className="h-btn-md w-btn-md shrink-0">
                      <AvatarImage src={profile.logo_url ?? undefined} alt="" />
                      {/* Inter 500: el monograma no hereda la serif cursiva del título (marca, sección Monograma). */}
                      <AvatarFallback className="font-sans not-italic text-xs font-medium">
                        {profile.name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    {profile.name}
                  </span>
                }
                subtitle={
                  <span className="inline-flex items-center gap-3 mt-1">
                    <StageBadge stage={profile.stage} />
                    {profile.business_model && (
                      <span>{businessModelLabel(profile.business_model)}</span>
                    )}
                    {profile.industry && <span>{profile.industry}</span>}
                  </span>
                }
              />

              <div ref={tabsRef} className="flex items-center gap-1 border-b border-border mt-6 mb-8 overflow-x-auto overflow-y-hidden">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    aria-current={tab === t.key ? "page" : undefined}
                    className={cn(
                      "hit-target rounded-none px-3 h-btn-lg text-base border-b-2 -mb-px whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                      tab === t.key
                        ? "border-text text-text font-medium"
                        : "border-transparent text-text-secondary hover:text-text"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {tab === "overview" && (
                <div className="space-y-6">
                  {company_id && <StartupDescriptionSection companyId={company_id} />}
                  <StartupProfileOverview
                    profile={profile}
                    startupName={profile.name}
                    lastDataPeriod={lastDataPeriod}
                    lastUpdateAt={lastUpdateAt}
                    sharedLoading={metrics.loading || !!shared.loadingReports}
                    noAccess={noAccess}
                    metricsFailed={metricsReadFailed}
                    updatesFailed={!!shared.isError}
                    errorStatus={shared.errorStatus}
                    onRetry={() => {
                      if (metricsReadFailed) retryMetrics();
                      if (shared.isError) shared.retry();
                    }}
                  />
                </div>
              )}

              {tab === "metrics" && (
                <MetricsGrid
                  emptyText={`${profile.name} no está compartiendo métricas con tu fondo.`}
                  noAccess={noAccess}
                  loading={metrics.loading}
                  loadError={metricsLoadError}
                  onRetry={retryMetrics}
                  metrics={allMetrics}
                  currentPeriod={metricsMonth}
                  onPeriodChange={setMetricsMonth}
                  periodOptions={monthOptions}
                  notice={monthNotice}
                  tileState={metricTileState}
                  resolveValue={resolveValue}
                  withoutCurrency={(m, month, year) => isWithoutCurrency(m, metrics.currencies, toPeriodString(month, year))}
                  onOpen={setOpenInfo}
                  updatedAt={metrics.updatedAt}
                  shareMode={metrics.shareMode}
                  sentAt={metrics.sentAt}
                  numberFormat={shared.numberFormat}
                />
              )}

              {tab === "updates" && (
                <Card>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <h2 className="text-md font-medium text-text-secondary">Updates</h2>
                    <div className="flex flex-wrap items-center gap-2">
                      {shared.reports.length > 1 && (
                        <Select value={shared.selectedId ?? undefined} onValueChange={shared.setSelectedId}>
                          <SelectTrigger className="w-full sm:w-auto" aria-label="Elegir update"><SelectValue /></SelectTrigger>
                          <SelectContent className="max-w-viewport">
                            {shared.reports.map((r) => (
                              <SelectItem key={r.report_id} value={r.report_id}>{reportOptionLabel(r)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {shared.reports.length > 0 && updatePeriod ? (
                        <Badge variant="neutral">Período: {periodLabel(updatePeriod)}</Badge>
                      ) : (
                        shared.reports.length > 0 && !!shared.selectedId && !shared.loadingDetail && (
                          shared.mode === "fixed" ? <Badge variant="neutral">Período no indicado</Badge> : <PeriodSelect period={updateMonth} onChange={setUpdateMonth} />
                        )
                      )}
                      {shared.reports.length > 0 && updateLinkMonth && !noAccess && (
                        <Button variant="ghost" size="sm" onClick={goToMetricsOfUpdate}>
                          Ver todas las métricas de {monthLongLabel(updateLinkMonth)}
                        </Button>
                      )}
                      {shared.selectedId && shared.sections && !noAccess && !shared.unavailable && !shared.snapshotMissing && (
                        <Button
                          onClick={handleExportPdf}
                          disabled={exportingPdf || pdfCalculating || !!pdfBlockedReason}
                          aria-describedby={pdfBlockedReason ? "pdf-no-disponible" : undefined}
                          icon={<Download aria-hidden="true" />}
                        >
                          {exportingPdf ? "Generando…" : pdfCalculating ? "Calculando…" : "Exportar PDF"}
                        </Button>
                      )}
                    </div>
                  </div>
                  {!noAccess && !shared.loadingReports && !shared.isError && shared.reports.length > 0 && (
                    <p className="text-base text-text-secondary">
                      Los updates que {profile.name} te envió. Cada uno es lo que quiso contarte de un mes.
                      {shared.mode === "fixed" ? " Se ven tal como los envió." : ""}
                    </p>
                  )}
                  {pdfBlockedReason && shared.selectedId && shared.sections && !noAccess && !shared.unavailable && !shared.snapshotMissing && (
                    <p id="pdf-no-disponible" className="text-xs text-text-secondary sm:text-right">{pdfBlockedReason}</p>
                  )}
                  {noAccess ? (
                    <EmptyState
                      icon={FileText}
                      title="No tienes acceso a esta información."
                      description="La conexión con esta startup ya no está activa. Si crees que es un error, revisa el estado en Conexiones."
                      bordered={false}
                      className="p-8"
                    />
                  ) : shared.loadingReports ? (
                    <LoadingState />
                  ) : shared.isError ? (
                    <LoadError what="los updates" status={shared.errorStatus} onRetry={shared.retry} forbiddenHint="Pídele acceso a la startup." bordered={false} className="p-8" />
                  ) : shared.reports.length === 0 ? (
                    <EmptyState
                      icon={FileText}
                      title={`${profile.name} todavía no te compartió ningún update.`}
                      description="Un update es el reporte periódico que la startup te envía con sus métricas. Cuando te lo comparta, lo verás aquí."
                      bordered={false}
                      className="p-8"
                    />
                  ) : shared.loadingDetail || metrics.loading ? (
                    <LoadingState />
                  ) : (
                    <SharedReportView
                      unavailable={shared.unavailable}
                      snapshotMissing={shared.snapshotMissing}
                      mode={shared.mode}
                      sections={shared.sections}
                      publishedAt={shared.publishedAt}
                      dataUpdatedAt={shared.dataUpdatedAt}
                      valuesSnapshot={shared.valuesSnapshot}
                      metricById={metricById}
                      periodStr={shared.period ?? toPeriodString(updateMonth.month, updateMonth.year)}
                      numberFormat={shared.numberFormat}
                      timezone={shared.timezone}
                      renderLive={() => (
                        <div className="space-y-8">
                          {(shared.sections ?? []).map((section, i) => (
                            <ReportSectionView
                              key={i}
                              section={section}
                              metricById={metricById}
                              currentInputs={currentInputs}
                              prevInputs={prevInputs}
                              historyInputs={historyInputs}
                              formulaHistory={formulaHistory}
                              calcDefs={allCalcDefs}
                              rawFieldValues={rawFieldValuesByPeriod[toPeriodString(updateMonth.month, updateMonth.year)] ?? {}}
                              prevRawFieldValues={rawFieldValuesByPeriod[toPeriodString(prev.m, prev.y)] ?? {}}
                              companyId={company_id ?? null}
                              period={updateMonth}
                              onInfo={setOpenInfo}
                              numberFormat={shared.numberFormat}
                              currencies={metrics.currencies}
                              showNote
                              moneyStyle="code"
                              changeLabel={variationLabel(toPeriodString(prev.m, prev.y), toPeriodString(updateMonth.month, updateMonth.year))}
                            />
                          ))}
                        </div>
                      )}
                    />
                  )}
                </Card>
              )}

              {tab === "data-room" && (
                <Card>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <h2 className="text-md font-medium text-text-secondary">Data Room</h2>
                    {sharedDocs.documents.length > 0 && (
                      <span className="text-base text-text-secondary">
                        {sharedDocs.documents.length} documento{sharedDocs.documents.length === 1 ? "" : "s"} compartido
                        {sharedDocs.documents.length === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  {noAccess ? (
                    <EmptyState
                      icon={FileText}
                      title="No tienes acceso a esta información."
                      description="La conexión con esta startup ya no está activa. Si crees que es un error, revisa el estado en Conexiones."
                      bordered={false}
                      className="p-8"
                    />
                  ) : sharedDocs.loading ? (
                    <LoadingState />
                  ) : sharedDocs.isError ? (
                    <LoadError what="los documentos" status={sharedDocs.errorStatus} onRetry={sharedDocs.retry} forbiddenHint="Pídele acceso a la startup." bordered={false} className="p-8" />
                  ) : sharedDocs.documents.length === 0 ? (
                    <EmptyState
                      icon={FileText}
                      title="Todavía no hay documentos compartidos."
                      description="Aquí verás los documentos del Data Room que la startup elija compartir con tu fondo. Todavía no marcó ninguno como visible."
                      bordered={false}
                      className="p-8"
                    />
                  ) : (
                    <>
                      <DataRoomBreadcrumbTrail
                        rootLabel="Data Room"
                        path={dataRoomBreadcrumbPath}
                        onNavigate={setCurrentFolderId}
                      />
                      {dataRoomChildFolders.length === 0 && dataRoomDocs.length === 0 ? (
                        <div className="px-4 py-8 text-center text-base text-text-secondary border border-border rounded-btn">
                          Esta carpeta está vacía. Vuelve a la carpeta anterior para ver los documentos compartidos.
                        </div>
                      ) : (
                        <div className="border border-border rounded-btn overflow-hidden">
                          {dataRoomChildFolders.map((node) => {
                            const folder: DataRoomFolder = {
                              id: node.id,
                              company_id: company_id ?? "",
                              name: node.name,
                              parent_folder_id: null,
                              is_locked: false,
                              roadmap_pillar_ids: [],
                              order_index: 0,
                              created_at: "",
                            };
                            return (
                              <FolderRow
                                key={node.id}
                                folder={folder}
                                docCount={docsByFolderId.get(node.id)?.length ?? 0}
                                subfolderCount={node.children.length}
                                documentIds={[]}
                                canEdit={false}
                                isOwner={false}
                                companyId={null}
                                onOpen={() => setCurrentFolderId(node.id)}
                                onRename={() => {}}
                                onMove={() => {}}
                                onDelete={() => {}}
                              />
                            );
                          })}
                          {currentFolderId === null && uncategorizedCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setCurrentFolderId(ROOT_LEGACY_ID)}
                              className="hit-target w-full flex items-center gap-3 px-4 py-3 border-b border-border last:border-0 text-left hover:bg-btn-ghost-hover-bg transition-colors focus-visible:outline-none focus-visible:shadow-focus"
                            >
                              <FolderIcon className={cn(iconStyles.icon, "text-text-secondary")} aria-hidden="true" />
                              <div className="flex-1 min-w-0">
                                <div className="text-base truncate">Sin categorizar</div>
                                <div className="text-xs text-text-secondary mt-1">
                                  Documentos subidos antes de las carpetas · {uncategorizedCount} documento{uncategorizedCount === 1 ? "" : "s"}
                                </div>
                              </div>
                            </button>
                          )}
                          {dataRoomDocs.map((doc) => (
                            <DocumentRow
                              key={doc.id}
                              doc={doc}
                              tasks={[]}
                              canEdit={false}
                              isOwner={false}
                              showRoadmapBadge={false}
                              highlighted={doc.id === deepLinkDocId}
                              onOpen={() => doc.file_url && !openExternalUrl(doc.file_url) && toast.error("No pudimos abrir el documento. Prueba de nuevo.")}
                              onUpload={() => {}}
                              onDelete={() => {}}
                              onLinkTask={() => {}}
                              onTogglePrivacy={() => {}}
                              onSetVerified={() => {}}
                            />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </Card>
              )}

              {tab === "tasks" && (
                <Card>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    {/* El fondo no ve "Readiness" (D85a, D96). */}
                    <h2 className="text-md font-medium text-text-secondary">Tareas</h2>
                    {/* Sin tareas pedidas el vacío de abajo ya ofrece "Pedir una tarea": no se repite aquí. */}
                    {fundTasks.length > 0 && (
                      <Button variant="primary" onClick={() => setAddingRequirement(true)} disabled={noAccess} icon={<Plus aria-hidden="true" />}>
                        Pedir una tarea
                      </Button>
                    )}
                  </div>
                  {noAccess ? (
                    <EmptyState
                      icon={Map}
                      title="No tienes acceso a esta información."
                      description="La conexión con esta startup ya no está activa. Si crees que es un error, revisa el estado en Conexiones."
                      bordered={false}
                      className="p-8"
                    />
                  ) : roadmap.loading ? (
                    <LoadingState />
                  ) : roadmap.isError ? (
                    roadmap.errorStatus === 401 ? null : (
                      <LoadError what="las tareas" status={roadmap.errorStatus} onRetry={roadmap.retry} forbiddenHint="Pídele acceso a la startup." />
                    )
                  ) : fundTasks.length === 0 ? (
                    <EmptyState
                      icon={Map}
                      title="Todavía no le has pedido tareas a esta startup."
                      description="Aquí verás cada tarea que le pidas y si la cumple a tiempo. La startup la ve en sus Tareas, con el nombre de tu fondo, y le avisamos por correo."
                      action={{ label: "Pedir una tarea", onClick: () => setAddingRequirement(true) }}
                      bordered={false}
                      className="p-8"
                    />
                  ) : (
                    <RoadmapTaskList
                      tasks={fundTasks}
                      onOpenTask={setOpenRoadmapTask}
                      onEditTask={setEditingTask}
                      onCancelTask={setCancelingTask}
                      onReopenTask={async (t) => {
                        if (!company_id) return;
                        // Se refresca siempre: si el servidor dice 409 (ya no estaba cumplida), la lista queda al día.
                        await reopenTask(company_id, t.startup_task_id);
                        queryClient.invalidateQueries({ queryKey: ["shared-roadmap", company_id] });
                      }}
                      currentUserId={user_id}
                      readOnly
                    />
                  )}
                </Card>
              )}

              {tab === "activity" && (
                <Card title="Actividad">
                  {noAccess ? (
                    <EmptyState
                      icon={FileText}
                      title="No tienes acceso a esta información."
                      description="La conexión con esta startup ya no está activa. Si crees que es un error, revisa el estado en Conexiones."
                      bordered={false}
                      className="p-8"
                    />
                  ) : activityLoading ? (
                    <LoadingState />
                  ) : activityFailed ? (
                    <LoadError what="la actividad" status={activityStatus} onRetry={retryActivity} forbiddenHint="Pídele acceso a la startup." bordered={false} className="p-8" />
                  ) : activityEvents.length === 0 ? (
                    <EmptyState
                      icon={FileText}
                      title="Todavía no hay actividad para mostrar."
                      description="Aquí verás lo que pasa con esta startup: updates compartidos y tareas que cumple. Aparece cuando comparte algo o cumple una tarea."
                      bordered={false}
                      className="p-8"
                    />
                  ) : (
                    <CardRows>
                      {activityEvents.map((e, i) => (
                        <CardRow key={`${e.related_id}-${i}`} className="justify-between text-base">
                          <span className="min-w-0 break-words">{e.summary}</span>
                          <span className="text-xs text-text-secondary shrink-0">
                            {new Date(e.occurred_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" })}
                          </span>
                        </CardRow>
                      ))}
                    </CardRows>
                  )}
                </Card>
              )}
            </>
          )
        )}
      </div>

      <MetricInfoSheet
        metric={openInfo}
        onClose={() => setOpenInfo(null)}
        history={infoHistory}
        numberFormat={shared.numberFormat}
        numberFormatLoading={false}
      />

      <RoadmapTaskDetailSheet task={openRoadmapTask} onClose={() => setOpenRoadmapTask(null)} />

      {profile && (
        <AddRoadmapTaskDialog
          open={addingRequirement}
          audience="fund"
          onOpenChange={setAddingRequirement}
          title={`Pedir una tarea a ${profile.name}`}
          description="La startup la ve en sus Tareas, con el nombre de tu fondo, y le avisamos por correo."
          onSaved={() => queryClient.invalidateQueries({ queryKey: ["shared-roadmap", company_id] })}
          companies={company_id ? [{ id: company_id, name: profile.name }] : []}
          hideTargetPicker
        />
      )}

      {editingTask && (
        <AddRoadmapTaskDialog
          open={!!editingTask}
          audience="fund"
          onOpenChange={(o) => !o && setEditingTask(null)}
          key={editingTask.startup_task_id}
          title={`Editar "${editingTask.title}"`}
          description="Cualquier miembro de tu fondo puede editar o cancelar las tareas que le pidió a esta startup. Solo se cambia lo que modifiques aquí."
          onSaved={() => {
            setEditingTask(null);
            queryClient.invalidateQueries({ queryKey: ["shared-roadmap", company_id] });
          }}
          task={{
            task_id: editingTask.task_id,
            title: editingTask.title,
            description: editingTask.description,
            criticality: editingTask.criticality,
            requires_doc: editingTask.requires_doc,
            requires_report: editingTask.requires_report,
            due_date: editingTask.due_date,
          }}
        />
      )}

      <ConfirmationDialog
        open={!!cancelingTask}
        onOpenChange={(o) => !o && setCancelingTask(null)}
        title="Cancelar tarea"
        description={
          <>
            Se cancela <strong>{cancelingTask?.title}</strong> para {profile?.name ?? "esta startup"} y deja de verse para las dos partes. Si le has pedido la misma tarea a otras startups, a ellas no les afecta. El historial se conserva.
          </>
        }
        confirmLabel="Cancelar tarea"
        variant="destructive"
        busy={cancelingSubmit}
        onConfirm={async () => {
          if (!cancelingTask || !company_id) return;
          const ok = await deleteTask(company_id, cancelingTask.startup_task_id);
          if (ok) {
            setCancelingTask(null);
            queryClient.invalidateQueries({ queryKey: ["shared-roadmap", company_id] });
          }
        }}
      />
    </AppLayout>
  );
}

// Grid de cards de la pestaña Métricas (Performance y KPIs unificados, D68) — mismo dato
// (metrics.metrics) que ya evalúa el resto de la pantalla, filtrado por
// metric_class. Click abre el mismo MetricInfoSheet que Updates.
function MetricsGrid({
  emptyText,
  noAccess,
  loading,
  loadError,
  onRetry,
  metrics,
  currentPeriod,
  onPeriodChange,
  periodOptions,
  notice,
  tileState,
  resolveValue,
  withoutCurrency,
  onOpen,
  updatedAt,
  shareMode,
  sentAt,
  numberFormat,
}: {
  numberFormat: NumberFormat | null;
  emptyText: string;
  noAccess: boolean;
  loading: boolean;
  loadError: boolean;
  onRetry: () => void;
  metrics: MetricDef[];
  currentPeriod: { month: number; year: number };
  onPeriodChange: (p: { month: number; year: number }) => void;
  periodOptions: string[] | undefined;
  /** Aviso cuando el ?month= de la URL no se pudo usar. */
  notice: string | null;
  /** "loading" mientras llega el valor de una métrica calculada: nunca se muestra "Sin dato" de un valor en camino. */
  tileState: (m: MetricDef) => "ready" | "loading";
  resolveValue: (m: MetricDef, month: number, year: number) => number | null;
  withoutCurrency: (m: MetricDef, month: number, year: number) => boolean;
  onOpen: (m: MetricDef) => void;
  updatedAt: string | null;
  shareMode: ShareMode | null;
  sentAt: string | null;
}) {
  if (noAccess) {
    return (
      <EmptyState
        icon={FileText}
        title="No tienes acceso a esta información."
        description="La conexión con esta startup ya no está activa."
        className="p-8"
      />
    );
  }
  if (loading) return <LoadingState variant="centered" className="py-12" />;
  if (loadError) return <LoadError what="las métricas" onRetry={onRetry} forbiddenHint="Pídele acceso a la startup." className="p-8" />;
  if (metrics.length === 0) {
    return <EmptyState icon={FileText} title={emptyText} description="Aquí verás sus métricas y cómo cambian mes a mes. Aparecen cuando la startup las comparte con tu fondo." className="p-8" />;
  }
  const prev = prevMonth(currentPeriod.month, currentPeriod.year);
  const currentKey = toPeriodString(currentPeriod.month, currentPeriod.year);
  const prevKey = toPeriodString(prev.m, prev.y);
  const when = updatedAt ? formatWhen(updatedAt, null) : "";
  // D79: con un reporte "fixed" o "mixed" los valores son los de la versión enviada, no los vivos.
  const sentWhen = (shareMode === "fixed" || shareMode === "mixed") && sentAt ? formatWhen(sentAt, null) : "";
  const freshness = freshnessLabels(shareMode, sentWhen, when);
  return (
    <div className="space-y-4">
    {notice && (
      <p role="status" className="rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base text-text-secondary">
        {notice}
      </p>
    )}
    <div className="flex items-center gap-3">
      <Label htmlFor="metrics-month" className="text-text-secondary">Mes</Label>
      <PeriodSelect id="metrics-month" period={currentPeriod} onChange={onPeriodChange} options={periodOptions} />
    </div>
    <p className="text-base text-text-secondary">
      Valores de {monthLongLabel(currentPeriod)} y su cambio frente al mes anterior.
      {freshness.length > 0 ? ` ${freshness.join(" · ")}` : ""}
    </p>
    <p className="text-base text-text-secondary">Toca una métrica para ver qué es, cómo se calcula y su evolución.</p>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {metrics.map((m) => {
        if (tileState(m) === "loading") return <StatTile key={m.id} label={m.name} value={null} state="loading" />;
        const raw = resolveValue(m, currentPeriod.month, currentPeriod.year);
        const isNotApplicable = notApplicable(m, raw);
        const current = applicableValue(m, raw);
        const prevValue = applicableValue(m, resolveValue(m, prev.m, prev.y));
        const change = percentChange(current, prevValue);
        const delta: StatDelta | undefined =
          change !== null ? variationDelta(change, variationLabel(prevKey, currentKey), numberFormat) : undefined;
        return (
          <StatTile
            key={m.id}
            label={m.name}
            value={current === null ? null : formatCardValue(current, m.unit, numberFormat, withoutCurrency(m, currentPeriod.month, currentPeriod.year), "code")}
            emptyLabel={isNotApplicable ? NOT_APPLICABLE_LABEL : undefined}
            delta={delta}
            context={isNotApplicable ? NOT_APPLICABLE_SHORT : change === null && current !== null ? variationDelta(null, null).text : undefined}
            onOpen={() => onOpen(m)}
          />
        );
      })}
    </div>
    </div>
  );
}
