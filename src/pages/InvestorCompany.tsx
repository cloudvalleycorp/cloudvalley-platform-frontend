import { openExternalUrl } from "@/lib/safeUrl";
import { redirectToLogin } from "@/lib/navigation";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Map, Download } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StageBadge } from "@/components/StageBadge";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useConnectedCompanyMetrics, type ShareMode } from "@/hooks/useConnectedCompanyMetrics";
import { useSharedFinancialReports } from "@/hooks/useSharedFinancialReports";
import { SharedReportView } from "@/components/investor/SharedReportView";
import { useReportViewTracking } from "@/hooks/useReportViewTracking";
import { EXPORT_REPORT_PDF_URL, type ExportReportPdfResponse } from "@/lib/financialReports";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { FileText } from "lucide-react";
import { ReportSectionView } from "@/components/metrics/ReportSectionView";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { MetricInfoSheet, type MetricHistoryPoint } from "@/components/metrics/MetricInfoSheet";
import { Button } from "@/components/ui/button";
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
import { percentChange, formatMetricValue } from "@/lib/metrics";
import { StartupDescriptionSection } from "@/components/profile/StartupDescriptionSection";
import { StartupProfileOverview } from "@/components/investor/StartupProfileOverview";
import { formatChangePercent, periodName, variationLabel } from "@/lib/variation";
import { isWithoutCurrency } from "@/lib/valueCurrency";
import { freshnessLabels } from "@/lib/shareFreshness";
import { periodKey, prevMonth, toPeriodString, periodRange, parsePeriodString, MONTH_LABELS } from "@/lib/metricPeriod";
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

const now = new Date();
// Mismo horizonte que infoHistory de abajo (12 meses incluyendo el actual)
// — punto de partida para el rango que le pide evaluate-metrics al abrir
// el detalle de una métrica.
const elevenMonthsAgo = (() => {
  let m = now.getMonth() + 1;
  let y = now.getFullYear();
  for (let i = 0; i < 11; i++) {
    const p = prevMonth(m, y);
    m = p.m;
    y = p.y;
  }
  return { m, y };
})();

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
  { key: "overview", label: "Overview" },
  { key: "metrics", label: "Métricas" },
  { key: "updates", label: "Updates" },
  { key: "data-room", label: "Data Room" },
  { key: "tasks", label: "Tasks" },
  { key: "activity", label: "Activity" },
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
    setSearchParams(next);
  };
  const rawTab = rawTabParam;
  useEffect(() => {
    if (rawTab === "performance" || rawTab === "kpis") {
      toast.info("Performance y KPIs ahora están juntos en la pestaña Métricas.");
      const next = new URLSearchParams(searchParams);
      next.set("tab", "metrics");
      setSearchParams(next, { replace: true });
      return;
    }
    if (rawTab && !TABS.some((t) => t.key === rawTab)) toast.info(`No reconocemos la pestaña "${rawTab}". Mostramos el resumen.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTab]);
  const deepLinkReportId = searchParams.get("report");
  const deepLinkDocId = searchParams.get("doc");

  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [status, setStatus] = useState<"loading" | "ok" | "forbidden" | "not_found" | "error">("loading");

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
        const data = (await res.json()) as CompanyProfile;
        setProfile(data);
        setStatus("ok");
      } catch {
        setStatus("error");
      }
    })();
  }, [company_id]);

  const [period, setPeriod] = useState({ month: now.getMonth() + 1, year: now.getFullYear() });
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
  // 24 meses de margen sobre el período elegido para que SUMLAST/AVGLAST/YTD
  // sigan calculando — se recalcula (y refetchea) al cambiar de período.
  const metricsRange = useMemo(() => periodRange(period, 24), [period]);
  const metrics = useConnectedCompanyMetrics(company_id ?? null, metricsRange);
  const shared = useSharedFinancialReports(company_id ?? null);
  const sharedDocs = useSharedDocuments(company_id ?? null);
  useUnauthorizedRedirect(shared.errorStatus ?? sharedDocs.errorStatus);
  const roadmap = useSharedRoadmap(company_id ?? null);
  const { events: activityEvents, loading: activityLoading } = useActivity({ company_id: company_id ?? undefined, page_size: 15 });
  // list-shared-roadmap ya devuelve solo las tareas de este fondo (sin catálogo admin).
  const fundTasks = useMemo(() => sortTasks(roadmap.tasks), [roadmap.tasks]);

  // "No access" (403) is distinto de "la conexión está activa pero todavía
  // no se compartió nada" — solo se avisa una vez, en la transición.
  const noAccess = metrics.forbidden || shared.forbidden || sharedDocs.forbidden || roadmap.forbidden;
  const wasForbidden = useRef(false);
  useEffect(() => {
    if (noAccess && !wasForbidden.current) {
      toast.error("No tenés acceso a la información financiera de esta empresa.");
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
      setPeriod({ month: m, year: y });
    }
  }, [shared.selectedId, shared.period, shared.loadingDetail]);

  // Analítica real de lectura (contrato 2026-09-11): manda open/heartbeat/
  // close mientras el visor del reporte (tab Updates) está abierto — el
  // estado "revisado" de list-reporting-status ahora se calcula solo del
  // lado backend a partir de esto (>=80% scroll y >=30s activos), reemplaza
  // el viejo markViewed + el toggle manual "Marcar revisado".
  useReportViewTracking(tab === "updates" ? (shared.selectedId ?? null) : null);

  const [exportingPdf, setExportingPdf] = useState(false);
  const handleExportPdf = async () => {
    if (!shared.selectedId) return;
    setExportingPdf(true);
    try {
      const res = await fetch(EXPORT_REPORT_PDF_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: shared.selectedId, period: toPeriodString(period.month, period.year) }),
      });
      if (!res.ok) {
        toast.error("No se pudo generar el PDF");
        return;
      }
      const data = (await res.json()) as ExportReportPdfResponse;
      if (!openExternalUrl(data?.download_url)) {
        toast.error("No se pudo generar el PDF");
        return;
      }
    } catch {
      toast.error("No se pudo generar el PDF");
    } finally {
      setExportingPdf(false);
    }
  };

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
    const doc = sharedDocs.documents.find((d) => d.id === deepLinkDocId);
    if (!doc) return;
    const leafId = doc.folder_path && doc.folder_path.length > 0 ? doc.folder_path[doc.folder_path.length - 1].id : ROOT_LEGACY_ID;
    setCurrentFolderId(leafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkDocId, sharedDocs.documents]);

  const { inputsForPeriod, currentInputs, prevInputs, prev, historyInputs, formulaHistory, baseRawFieldPeriods } =
    useMetricReportData({ metrics: metrics.metrics, entries: metrics.entries, period });

  // Ver Metrics.tsx: misma idea, una sola resolución deduplicada de
  // FIELDSUM/etc. para toda la pantalla.
  const allFormulas = useMemo(() => allCalcDefs.map((d) => d.formula_expression), [allCalcDefs]);
  const { valuesByPeriod: rawFieldValuesByPeriod } = useRawFieldValues(company_id ?? null, baseRawFieldPeriods, allFormulas);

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
  const prevOfCurrent = prevMonth(period.month, period.year);
  const queryMetricIds = useMemo(
    () => metrics.metrics.filter((m) => m.metric_type === "calculated" && m.query).map((m) => m.id),
    [metrics.metrics]
  );
  const evaluated = useEvaluatedMetrics(
    company_id ?? null,
    queryMetricIds,
    queryMetricIds.length > 0
      ? { period_from: toPeriodString(prevOfCurrent.m, prevOfCurrent.y), period_to: toPeriodString(period.month, period.year) }
      : null
  );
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

  // F.1: lo último que la startup le compartió al fondo.
  const lastDataPeriod = useMemo(() => {
    let last: string | null = null;
    for (const series of Object.values(metrics.entries ?? {})) {
      for (const [p, v] of Object.entries(series ?? {})) {
        if (typeof v === "number" && Number.isFinite(v) && (last === null || p > last)) last = p;
      }
    }
    return last;
  }, [metrics.entries]);
  const lastUpdateAt = useMemo(() => {
    let last: string | null = null;
    for (const r of shared.reports) if (r.published_at && (last === null || r.published_at > last)) last = r.published_at;
    return last;
  }, [shared.reports]);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (!isOrgViewer) return <WrongRoleScreen area="fund" />;

  const idx = portfolio_company_ids.findIndex((id) => id === company_id);
  const name = idx >= 0 ? portfolio_company_names[idx] : null;

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-8 py-12">
        <BackLink to="/portfolio" label="Volver al portfolio" className="mb-6" />
        {name === null ? (
          <div className="text-sm text-muted-foreground">
            Esta empresa no forma parte del portfolio de {fund_name ?? "tu fondo"}.
          </div>
        ) : status === "loading" ? (
          <LoadingState variant="inline" />
        ) : status === "forbidden" ? (
          <div className="text-sm text-muted-foreground">Tu fondo no tiene una conexión activa con esta startup, por eso no podés ver su perfil. Si creés que es un error, revisá el estado en Conexiones.</div>
        ) : status === "not_found" ? (
          <div className="text-sm text-muted-foreground">Empresa no encontrada.</div>
        ) : status === "error" ? (
          <div className="text-sm text-muted-foreground">No se pudo cargar el perfil de la empresa.</div>
        ) : (
          profile && (
            <>
              <PageHeader
                title={
                  <span className="inline-flex items-center gap-3">
                    <Avatar className="h-9 w-9 shrink-0">
                      <AvatarImage src={profile.logo_url ?? undefined} alt="" />
                      <AvatarFallback className="text-xs font-medium">
                        {profile.name.trim().slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    {profile.name}
                  </span>
                }
                subtitle={
                  <span className="inline-flex items-center gap-3 mt-1">
                    <StageBadge stage={profile.stage} />
                    {profile.business_model && (
                      <span className="capitalize">{profile.business_model.replace("_", " ")}</span>
                    )}
                    {profile.industry && <span>{profile.industry}</span>}
                  </span>
                }
              />

              <div className="flex items-center gap-1 border-b border-border mt-6 mb-8 overflow-x-auto">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    aria-current={tab === t.key ? "page" : undefined}
                    className={cn(
                      "px-3 py-2 text-sm border-b-2 -mb-px whitespace-nowrap transition-colors",
                      tab === t.key
                        ? "border-foreground text-foreground font-medium"
                        : "border-transparent text-muted-foreground hover:text-foreground"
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
                  />
                </div>
              )}

              {tab === "metrics" && (
                <MetricsGrid
                  emptyText={`${profile.name} todavía no publicó métricas.`}
                  noAccess={noAccess}
                  loading={metrics.loading}
                  metrics={allMetrics}
                  currentPeriod={period}
                  resolveValue={resolveValue}
                  withoutCurrency={(m, month, year) => isWithoutCurrency(m, metrics.currencies, toPeriodString(month, year))}
                  onOpen={setOpenInfo}
                  updatedAt={metrics.updatedAt}
                  shareMode={metrics.shareMode}
                  sentAt={metrics.sentAt}
                />
              )}

              {tab === "updates" && (
                <SectionCard
                  title="Updates"
                  action={
                    <>
                      {shared.reports.length > 1 && (
                        <Select value={shared.selectedId ?? undefined} onValueChange={shared.setSelectedId}>
                          <SelectTrigger className="w-full sm:w-56 h-9"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {shared.reports.map((r) => (
                              <SelectItem key={r.report_id} value={r.report_id}>{r.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {shared.reports.length > 0 &&
                        (shared.period ? (
                          <span className="inline-flex items-center h-9 px-3 rounded-md border border-border bg-surface text-sm text-muted-foreground">
                            Período: {MONTH_LABELS[parsePeriodString(shared.period).m - 1]} {parsePeriodString(shared.period).y}
                          </span>
                        ) : (
                          <PeriodSelect period={period} onChange={setPeriod} />
                        ))}
                      {shared.selectedId && shared.mode !== "fixed" && !shared.unavailable && !shared.snapshotMissing && (
                        <Button size="sm" variant="outline" onClick={handleExportPdf} disabled={exportingPdf}>
                          <Download size={13} strokeWidth={1.5} className="mr-1.5" aria-hidden="true" />
                          {exportingPdf ? "Generando…" : "Exportar PDF"}
                        </Button>
                      )}
                    </>
                  }
                >
                  {noAccess ? (
                    <EmptyState
                      icon={FileText}
                      title="No tenés acceso a esta información."
                      description="La conexión con esta empresa ya no está activa."
                      className="p-8"
                    />
                  ) : shared.loadingReports ? (
                    <LoadingState />
                  ) : shared.isError ? (
                    <LoadError what="los updates" status={shared.errorStatus} onRetry={shared.retry} forbiddenHint="Pedile acceso a la startup." bordered={false} className="p-8" />
                  ) : shared.reports.length === 0 ? (
                    <EmptyState icon={FileText} title={`${profile.name} todavía no te compartió ningún update.`} className="p-8" />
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
                      periodStr={shared.period ?? toPeriodString(period.month, period.year)}
                      numberFormat={shared.numberFormat}
                      timezone={shared.timezone}
                      renderLive={() => (
                        <div className="space-y-10">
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
                              rawFieldValues={rawFieldValuesByPeriod[toPeriodString(period.month, period.year)] ?? {}}
                              prevRawFieldValues={rawFieldValuesByPeriod[toPeriodString(prev.m, prev.y)] ?? {}}
                              companyId={company_id ?? null}
                              period={period}
                              onInfo={setOpenInfo}
                              numberFormat={shared.numberFormat}
                              currencies={metrics.currencies}
                            />
                          ))}
                        </div>
                      )}
                    />
                  )}
                </SectionCard>
              )}

              {tab === "data-room" && (
                <SectionCard
                  title="Data Room"
                  action={
                    sharedDocs.documents.length > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {sharedDocs.documents.length} documento{sharedDocs.documents.length === 1 ? "" : "s"} compartido
                        {sharedDocs.documents.length === 1 ? "" : "s"}
                      </span>
                    )
                  }
                >
                  {noAccess ? (
                    <EmptyState
                      icon={FileText}
                      title="No tenés acceso a esta información."
                      description="La conexión con esta empresa ya no está activa."
                      className="p-8"
                    />
                  ) : sharedDocs.loading ? (
                    <LoadingState />
                  ) : sharedDocs.isError ? (
                    <LoadError what="los documentos" status={sharedDocs.errorStatus} onRetry={sharedDocs.retry} forbiddenHint="Pedile acceso a la startup." bordered={false} className="p-8" />
                  ) : sharedDocs.documents.length === 0 ? (
                    <EmptyState
                      icon={FileText}
                      title="Todavía no hay documentos compartidos."
                      description="La startup no marcó ningún documento como visible para tu organización."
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
                        <div className="px-4 py-10 text-center text-sm text-muted-foreground border border-border rounded-lg">
                          Esta carpeta está vacía.
                        </div>
                      ) : (
                        <div className="border border-border rounded-lg overflow-hidden">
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
                              className="w-full flex items-center gap-3 px-4 py-2.5 border-b border-border/50 last:border-0 text-left hover:bg-surface/60 transition-colors"
                            >
                              <FolderIcon size={16} strokeWidth={1.5} className="text-muted-foreground shrink-0" aria-hidden="true" />
                              <div className="flex-1 min-w-0">
                                <div className="text-sm truncate">Sin categorizar</div>
                                <div className="text-xs text-muted-foreground mt-0.5">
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
                              onOpen={() => doc.file_url && !openExternalUrl(doc.file_url) && toast.error("No pudimos abrir el documento. Probá de nuevo.")}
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
                </SectionCard>
              )}

              {tab === "tasks" && (
                <SectionCard
                  title={
                    // El fondo no ve "Readiness" (D85a, D96).
                    "Tasks"
                  }
                  action={
                    <Button variant="outline" size="sm" onClick={() => setAddingRequirement(true)} disabled={noAccess}>
                      <Plus size={13} strokeWidth={1.5} className="mr-1.5" /> Pedir una tarea
                    </Button>
                  }
                >
                  {noAccess ? (
                    <EmptyState
                      icon={Map}
                      title="No tenés acceso a esta información."
                      description="La conexión con esta empresa ya no está activa."
                      className="p-8"
                    />
                  ) : roadmap.loading ? (
                    <LoadingState />
                  ) : roadmap.isError ? (
                    roadmap.errorStatus === 401 ? null : (
                      <LoadError what="las tareas" status={roadmap.errorStatus} onRetry={roadmap.retry} forbiddenHint="Pedile acceso a la startup." />
                    )
                  ) : fundTasks.length === 0 ? (
                    <EmptyState
                      icon={Map}
                      title="Todavía no le pediste tareas a esta startup."
                      description="Pedile la primera con el botón de arriba. Le avisamos por email."
                      action={{ label: "Pedir una tarea", onClick: () => setAddingRequirement(true) }}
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
                </SectionCard>
              )}

              {tab === "activity" && (
                <SectionCard title="Activity">
                  {noAccess ? (
                    <EmptyState
                      icon={FileText}
                      title="No tenés acceso a esta información."
                      description="La conexión con esta empresa ya no está activa."
                      className="p-8"
                    />
                  ) : activityLoading ? (
                    <LoadingState />
                  ) : activityEvents.length === 0 ? (
                    <EmptyState icon={FileText} title="Todavía no hay actividad para mostrar." className="p-8" />
                  ) : (
                    <div className="divide-y divide-border">
                      {activityEvents.map((e, i) => (
                        <div key={`${e.related_id}-${i}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                          <span className="text-foreground">{e.summary}</span>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {new Date(e.occurred_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              )}
            </>
          )
        )}
      </div>

      <MetricInfoSheet metric={openInfo} onClose={() => setOpenInfo(null)} history={infoHistory} />

      <RoadmapTaskDetailSheet task={openRoadmapTask} onClose={() => setOpenRoadmapTask(null)} />

      {profile && (
        <AddRoadmapTaskDialog
          open={addingRequirement}
          onOpenChange={setAddingRequirement}
          title={`Pedir una tarea a ${profile.name}`}
          description="La startup la ve en su Roadmap con el nombre de tu fondo y le avisamos por email."
          onSaved={() => queryClient.invalidateQueries({ queryKey: ["shared-roadmap", company_id] })}
          companies={company_id ? [{ id: company_id, name: profile.name }] : []}
          hideTargetPicker
        />
      )}

      {editingTask && (
        <AddRoadmapTaskDialog
          open={!!editingTask}
          onOpenChange={(o) => !o && setEditingTask(null)}
          key={editingTask.startup_task_id}
          title={`Editar "${editingTask.title}"`}
          description="Cualquier miembro de tu fondo puede editar o cancelar las tareas que le pidió a esta startup. Solo se cambia lo que modifiques acá."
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
            Se cancela <strong>{cancelingTask?.title}</strong> para {profile?.name ?? "esta startup"} y deja de verse para las dos partes. Si le pediste la misma tarea a otras startups, a ellas no les afecta. El historial se conserva.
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
  metrics,
  currentPeriod,
  resolveValue,
  withoutCurrency,
  onOpen,
  updatedAt,
  shareMode,
  sentAt,
}: {
  emptyText: string;
  noAccess: boolean;
  loading: boolean;
  metrics: MetricDef[];
  currentPeriod: { month: number; year: number };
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
        title="No tenés acceso a esta información."
        description="La conexión con esta empresa ya no está activa."
        className="p-8"
      />
    );
  }
  if (loading) return <LoadingState variant="centered" className="py-16" />;
  if (metrics.length === 0) {
    return <EmptyState icon={FileText} title={emptyText} className="p-8" />;
  }
  const prev = prevMonth(currentPeriod.month, currentPeriod.year);
  const currentKey = toPeriodString(currentPeriod.month, currentPeriod.year);
  const prevKey = toPeriodString(prev.m, prev.y);
  const when = updatedAt ? formatWhen(updatedAt, null) : "";
  // D79: con un reporte "fixed" o "mixed" los valores son los de la versión enviada, no los vivos.
  const sentWhen = (shareMode === "fixed" || shareMode === "mixed") && sentAt ? formatWhen(sentAt, null) : "";
  const freshness = freshnessLabels(shareMode, sentWhen, when);
  return (
    <div className="space-y-3">
    {freshness.length > 0 && (
      <p className="text-xs text-muted-foreground">
        {freshness.map((label, i) => (
          <span key={label}>
            {i > 0 && <span className="mx-1.5 text-border">·</span>}
            {label}
          </span>
        ))}
      </p>
    )}
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {metrics.map((m) => {
        const current = resolveValue(m, currentPeriod.month, currentPeriod.year);
        const prevValue = resolveValue(m, prev.m, prev.y);
        const change = percentChange(current, prevValue);
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onOpen(m)}
            className="text-left border border-border rounded-lg bg-card p-3 hover:border-foreground/30 transition-colors"
          >
            <p className="text-[0.6875rem] text-muted-foreground uppercase tracking-wide truncate">{m.name}</p>
            <p className="text-lg font-medium text-foreground tabular-nums mt-1">{formatMetricValue(current, m.unit, withoutCurrency(m, currentPeriod.month, currentPeriod.year))}</p>
            {change !== null ? (
              <p className={cn("text-xs mt-0.5 tabular-nums", change >= 0 ? "text-success-dark" : "text-destructive-dark")}>
                {change >= 0 ? "↑" : "↓"} {formatChangePercent(change)}%{" "}
                <span className="font-normal text-muted-foreground">{variationLabel(prevKey, currentKey)}</span>
              </p>
            ) : (
              current !== null && <p className="text-xs mt-0.5 text-muted-foreground">Sin dato en {periodName(prevKey, currentPeriod.year)} para comparar</p>
            )}
          </button>
        );
      })}
    </div>
    </div>
  );
}
