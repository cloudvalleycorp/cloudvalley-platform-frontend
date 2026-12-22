import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  LIST_PORTFOLIO_METRICS_DASHBOARD_URL,
  type PortfolioMetricsDashboardParams,
  type PortfolioMetricsDashboardResponse,
} from "@/lib/metricRequirements";

type Result = PortfolioMetricsDashboardResponse & { forbidden: boolean; rateLimited: boolean; failed: boolean };

const EMPTY: Result = { periods: [], rows: [], portfolio_aggregates: {}, skipped: [], forbidden: false, rateLimited: false, failed: false };

type Options = {
  requirementIds?: string[];
  metricIds?: string[]; // KPIs propios (origin="own_metric"), contrato ampliado 2026-08-23
  segmentId?: string;
  // Opcional (por defecto true): false no pide nada. Con enabled=false el estado no es "cargando" (no hay fetch): quien lo use no debe leerlo como "sin datos".
  enabled?: boolean;
};

// Serializa PortfolioMetricsDashboardParams (3 modos mutuamente
// excluyentes) a query string — "range" reemplaza el mes fijo por un rango
// relativo, habilita el modo Trend de Portfolio Compare.
function paramsToQuery(params: PortfolioMetricsDashboardParams): Record<string, string> {
  if ("range" in params) {
    if (params.range === "custom") return { range: "custom", from: params.from, to: params.to };
    return { range: params.range };
  }
  if ("period" in params) return { period: params.period };
  return { period_from: params.period_from, period_to: params.period_to };
}

async function fetchDashboard(params: PortfolioMetricsDashboardParams, opts: Options, signal?: AbortSignal): Promise<Result> {
  const query = new URLSearchParams(paramsToQuery(params));
  if (opts.requirementIds && opts.requirementIds.length > 0) query.set("requirement_ids", opts.requirementIds.join(","));
  if (opts.metricIds && opts.metricIds.length > 0) query.set("metric_ids", opts.metricIds.join(","));
  if (opts.segmentId) query.set("segment_id", opts.segmentId);
  const res = await fetch(`${LIST_PORTFOLIO_METRICS_DASHBOARD_URL}?${query.toString()}`, {
    credentials: "include",
    signal,
  });
  if (res.status === 403) return { ...EMPTY, forbidden: true };
  // 429 es un rate limit propio de este endpoint (el más costoso del set,
  // evalúa startup×requisito×período) — mensaje explícito de "esperá un
  // momento" en vez de reintentar automático o mostrar vacío en silencio.
  if (res.status === 429) return { ...EMPTY, rateLimited: true };
  // Un fallo del servidor (500, 504...) no es "sin datos": se marca para mostrar el error con reintento en vez de una vista vacía.
  if (!res.ok) return { ...EMPTY, failed: true };
  const data = await res.json();
  return {
    periods: Array.isArray(data?.periods) ? data.periods : [],
    rows: Array.isArray(data?.rows) ? data.rows : [],
    portfolio_aggregates: data?.portfolio_aggregates ?? {},
    skipped: Array.isArray(data?.skipped) ? data.skipped : [],
    forbidden: false,
    rateLimited: false,
    failed: false,
  };
}

// Reemplaza el patrón N+1 anterior (un useConnectedCompanyMetrics por fila,
// que además no evaluaba métricas query-based) — un único fetch bulk que
// resuelve, para cada startup×requisito, el link vigente y evalúa el query
// propio de esa startup. El fondo nunca aporta lógica de cálculo.
export function usePortfolioMetricsDashboard(params: PortfolioMetricsDashboardParams, opts: Options = {}) {
  const periodKey =
    "range" in params
      ? params.range === "custom"
        ? `custom:${params.from}:${params.to}`
        : params.range
      : "period" in params
        ? params.period
        : `${params.period_from}:${params.period_to}`;
  const reqKey = [...(opts.requirementIds ?? [])].sort().join(",");
  const metricKey = [...(opts.metricIds ?? [])].sort().join(",");
  const { data = EMPTY, isLoading: loading, isError, refetch, isPlaceholderData } = useQuery({
    queryKey: ["portfolio-metrics-dashboard", periodKey, reqKey, metricKey, opts.segmentId ?? ""],
    // signal: salir de la pantalla o cambiar de clave cancela la petición en curso.
    queryFn: ({ signal }) => fetchDashboard(params, opts, signal),
    // Cambiar de rango o de métrica no borra la pantalla: se muestra lo anterior hasta que llega lo nuevo (la carga en frío tarda unos segundos).
    placeholderData: keepPreviousData,
    // 429 no se reintenta automático — la spec pide "sin reintento
    // inmediato", así que no sumamos más presión al rate limit del fondo.
    retry: () => false,
    enabled: opts.enabled ?? true,
  });
  return {
    periods: data.periods,
    rows: data.rows,
    portfolioAggregates: data.portfolio_aggregates,
    skipped: data.skipped,
    loading,
    forbidden: data.forbidden,
    rateLimited: data.rateLimited,
    failed: data.failed || isError,
    // true mientras se muestra lo del rango anterior y llega lo nuevo: la pantalla no debe presentarlo como el rango elegido.
    refreshing: isPlaceholderData,
    refetch,
  };
}
