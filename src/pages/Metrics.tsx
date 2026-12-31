import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useMemo } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";
import { useSheetsSources } from "@/hooks/useSheetsSources";
import { useOpenAssistant } from "@/contexts/AssistantContext";
import { parseMonthParam, periodRange, parsePeriodString } from "@/lib/metricPeriod";
import { lastCompletePeriod } from "@/lib/variation";
import { parseMetricsTab, isMetricsSectionUnavailable, CONNECT_SHEET_URL, type MetricsTab } from "@/lib/metricsNavigation";
import { usePremiumStatus, SHEETS_VISIBLE } from "@/lib/features";
import { Button } from "@/components/ds";
import { MetricsOverviewTab } from "@/components/metrics/MetricsOverviewTab";
import { MetricsDataSourcesTab } from "@/components/metrics/MetricsDataSourcesTab";
import { MetricsDataHealthTab } from "@/components/metrics/MetricsDataHealthTab";
import { MetricsExplorerTab } from "@/components/metrics/MetricsExplorerTab";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";

// La navegación entre secciones vive en el grupo colapsable "Métricas" del
// sidebar (AppSidebar.tsx) — este título/subtítulo por tab reemplaza al tab
// bar que antes se repetía acá arriba, duplicando exactamente esos mismos 4
// destinos.
const TAB_HEADER: Record<MetricsTab, { title: string; subtitle: string }> = {
  overview: { title: "Métricas", subtitle: "Tendencia real y el origen de cada número a un clic." },
  sources: { title: "Fuentes de datos", subtitle: "Revisa qué tan al día está cada fuente y cuántas métricas dependen de ella." },
  health: { title: "Salud de datos", subtitle: "Problemas reales agrupados por severidad. Nada inventado." },
  explorer: { title: "Valores", subtitle: "Carga tus números y mira de dónde sale cada métrica." },
};

export default function Metrics() {
  const { role, company_id, is_owner, loading: authLoading, user } = useAuth();
  const { metricId } = useParams<{ metricId?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab: MetricsTab = metricId ? "explorer" : parseMetricsTab(searchParams);
  // El Asistente vive solo en el header desde 2026-09-06 (ver AppLayout.tsx,
  // ya resuelve surface="metrics" + selectedMetricId por URL solo) — esto
  // abre ESE panel en vez de mantener uno propio acá.
  const openAssistant = useOpenAssistant();

  // Rango compartido por Overview/Fuentes/Salud — no depende de navegación
  // de período como Explorador (que tiene su propio year/period, ver
  // MetricsExplorerTab), así que un rango fijo de 12 meses alcanza para KPIs
  // + evaluación de conflictos. Explorador llama useFinancialMetrics por su
  // cuenta con su propio rango — evita acoplar su navegador de año/mes al de
  // estos tres tabs (ver comentario en MetricsExplorerTab.tsx).
  // Overview: ?month=AAAA-MM elige el mes que se mira (filtro: reemplaza la entrada del historial). Inválido o futuro: último mes cerrado, con aviso (igual que el Explorador).
  const mesParam = requestedTab === "overview" ? searchParams.get("month") : null;
  const parsedMonth = parseMonthParam(mesParam);
  const overviewPeriod = useMemo(
    () => {
      if (parsedMonth) return parsedMonth;
      // El mes en curso está incompleto: sin ?month= válido se mira el último mes cerrado (helper compartido con el Explorador).
      const closed = parsePeriodString(lastCompletePeriod());
      return { month: closed.m, year: closed.y };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parsedMonth?.month, parsedMonth?.year]
  );
  const overviewMonthInvalid = mesParam !== null && parsedMonth === null;
  const overviewRange = useMemo(() => periodRange(overviewPeriod, 12), [overviewPeriod]);
  const setOverviewPeriod = (p: { month: number; year: number }) => {
    const next = new URLSearchParams(searchParams);
    next.set("month", `${p.year}-${String(p.month).padStart(2, "0")}`);
    setSearchParams(next, { replace: true });
  };
  const financial = useFinancialMetrics(company_id, overviewRange);
  useUnauthorizedRedirect(financial.errorStatus);

  // Campos crudos + conexiones + cuentas de Google — compartidos por
  // Fuentes de datos, Salud de datos, y el lineage de Overview/Explorador
  // (y desde esta pasada, también por Data Readiness en el Dashboard).
  const { rawFields, connections, accounts, loading: loadingSources, reload: reloadSources } = useSheetsSources(company_id, !!is_owner);

  const premium = usePremiumStatus(company_id, !!is_owner && SHEETS_VISIBLE);

  // Bug real (auditado 2026-09-21): sin guard de rol, investor/admin caían
  // acá con company_id null y los 4 tabs renderizaban vacíos/rotos sin
  // ningún mensaje. Mismo criterio que Reporting.tsx/DataRoom.tsx.
  //
  // Segundo bug real, encontrado en vivo auditando Roadmap.tsx (2026-09-29):
  // faltaba esperar a `authLoading` — `role` arranca en `null` mientras
  // useAuth() resuelve la sesión, así que una recarga completa evaluaba
  // `role !== "user"` como true por un instante. Reporting.tsx/
  // GrowthTrackerSheets.tsx/DataRoom.tsx ya tenían este guard bien puesto,
  // solo Dashboard/Roadmap/Metrics lo tenían faltante.
  if (authLoading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;
  // Planillas ocultas (ADR-0072, D170): Fuentes y Salud de datos no existen; los enlaces viejos vuelven al Overview.
  if (!SHEETS_VISIBLE && (requestedTab === "sources" || requestedTab === "health")) return <Navigate to="/metrics" replace />;

  // Fuentes y Salud de datos solo existen si hay planillas conectadas; sin ellas se muestra el Explorador (valor por defecto)
  // con un aviso explícito, sin redirección muda ni pantalla en blanco.
  // La excepción es ?connect=1: es la entrada para conectar la primera planilla (ver CONNECT_SHEET_URL).
  const sectionUnavailable = !loadingSources && isMetricsSectionUnavailable(requestedTab, searchParams, connections.length > 0);
  const activeTab: MetricsTab = sectionUnavailable ? "explorer" : requestedTab;
  // El aviso va donde se miran y cargan los números, no en Fuentes ni en Salud de datos.
  // Conectar planillas es del dueño: a un miembro no se le ofrece ni se le dice que es premium.
  const showConnectPrompt = SHEETS_VISIBLE && !!is_owner && !loadingSources && connections.length === 0 && (activeTab === "overview" || activeTab === "explorer");

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader size="compact" title={TAB_HEADER[activeTab].title} subtitle={TAB_HEADER[activeTab].subtitle} />

        {sectionUnavailable && (
          <p role="status" className="mb-6 rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base text-text-secondary">
            Esa sección no está disponible para tu startup todavía. Te mostramos Valores.
          </p>
        )}

        {/* Premium no otorgado no se ofrece ni se menciona (D125): el aviso solo aparece si la función está disponible. */}
        {showConnectPrompt &&
          (premium.locked ? null : (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-btn border border-border bg-surface-sidebar px-4 py-3">
              <p className="text-base text-text-secondary">Si tus números están en una planilla, conéctala y armamos tus métricas a partir de ella.</p>
              <Button type="button" variant="secondary" onClick={() => navigate(CONNECT_SHEET_URL)}>
                Conectar una planilla
              </Button>
            </div>
          ))}

        {activeTab === "overview" && overviewMonthInvalid && (
          <p role="status" className="mb-6 rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base text-text-secondary">
            Ese mes no está disponible. Te mostramos el último mes cerrado.
          </p>
        )}

        {activeTab === "overview" && financial.isError && financial.errorStatus !== 401 && (
          <LoadError what="tus métricas" status={financial.errorStatus} onRetry={financial.retry} />
        )}

        {activeTab === "overview" && !financial.isError && (
          <MetricsOverviewTab
            companyId={company_id}
            metrics={financial.metrics}
            warnings={financial.warnings}
            fundRequired={financial.fundRequired}
            privacy={financial.privacy}
            rawFields={rawFields}
            loading={financial.loading}
            onChanged={() => {
              financial.reload();
              reloadSources();
            }}
            onGoToExplorer={(fulfillRequirementId) => {
              const params = fulfillRequirementId ? { tab: "explorer", fulfill: fulfillRequirementId } : { tab: "explorer" };
              setSearchParams(params);
            }}
            entries={financial.entries}
            currencies={financial.currencies}
            valuesByCurrency={financial.valuesByCurrency}
            recordsFailed={financial.recordsFailed}
            period={overviewPeriod}
            onPeriodChange={setOverviewPeriod}
            onGoToInput={(m) => setSearchParams({ tab: "explorer", load: m.id })}
            onOpenMetric={(id) => navigate(`/metrics/${id}`)}
          />
        )}

        {activeTab === "sources" && (
          <MetricsDataSourcesTab
            companyId={company_id}
            isOwner={is_owner}
            connections={connections}
            accounts={accounts}
            metrics={financial.metrics}
            rawFields={rawFields}
            loading={loadingSources}
          />
        )}

        {activeTab === "health" && (
          <MetricsDataHealthTab
            companyId={company_id}
            metrics={financial.metrics}
            warnings={financial.warnings}
            rawFields={rawFields}
            connections={connections}
            accounts={accounts}
            importLogs={financial.logs}
            loading={financial.loading || loadingSources}
          />
        )}

        {activeTab === "explorer" && (
          <MetricsExplorerTab
            companyId={company_id}
            isOwner={is_owner}
            canConnectSource={SHEETS_VISIBLE && !!is_owner && !premium.locked}
            metricId={metricId}
            navigate={navigate}
            rawFields={rawFields}
            onOpenAssistant={(metricId) => openAssistant({ selectedMetricId: metricId })}
            onDataChanged={() => {
              financial.reload();
              reloadSources();
            }}
          />
        )}
      </div>
    </AppLayout>
  );
}
