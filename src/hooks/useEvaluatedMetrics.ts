import { useQuery } from "@tanstack/react-query";
import {
  EVALUATE_METRICS_URL,
  EVALUATE_METRICS_MAX_IDS,
  type EvaluateMetricsPeriodSpec,
  type EvaluateMetricsResponse,
  type MetricScenario,
} from "@/lib/financialData";
import { errorStatus } from "@/lib/loadError";

// Motivo con el que se marcan las métricas cuando el servidor respondió con error (4xx/5xx): el fetch no lanza
// para no cambiar el contrato de los demás consumidores, así que el hook reconoce el fallo por este motivo.
export const EVALUATE_SERVER_ERROR_REASON = "No se pudo calcular (error del servidor).";

// Respuesta del fetch más el estado HTTP cuando el servidor falló (solo lo lee el hook, para distinguir 401/403).
type EvaluateFetchResult = EvaluateMetricsResponse & { failedStatus?: number };

async function fetchEvaluatedMetrics(
  companyId: string,
  metricIds: string[],
  periodSpec: EvaluateMetricsPeriodSpec,
  scenario: MetricScenario
): Promise<EvaluateFetchResult> {
  const res = await fetch(EVALUATE_METRICS_URL, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      company_id: companyId,
      metric_ids: metricIds,
      ...periodSpec,
      ...(scenario !== "actual" ? { scenario } : {}),
    }),
  });
  if (!res.ok) {
    return {
      values: {},
      periods: [],
      skipped: metricIds.map((metric_id) => ({ metric_id, reason: EVALUATE_SERVER_ERROR_REASON })),
      metric_metadata: {},
      scenario,
      failedStatus: res.status,
    };
  }
  return (await res.json()) as EvaluateMetricsResponse;
}

/**
 * Valores ya calculados en el backend para métricas `query`-based — ver
 * evaluate-metrics (contrato 2026-08-11). Reemplaza a formulaEngine.ts +
 * query-raw-fields del lado de lectura para estas (esas dos siguen
 * resolviendo las métricas legacy con formula_expression, sin cambios).
 *
 * Costoso del lado del servidor — cada (metric_id × período) puede disparar
 * una agregación real contra Firestore, secuencial. Por eso: 1) el caller
 * solo debe pasar los metric_ids/períodos que la pantalla efectivamente
 * muestra en ese momento, nunca todo el catálogo × todo el histórico, y 2)
 * react-query cachea por (company, metricIds, período) — cambiar de tab o
 * volver a una vista ya cargada no vuelve a pedir lo mismo.
 *
 * metricIds se trunca a EVALUATE_METRICS_MAX_IDS (límite del backend) — en
 * la práctica ninguna pantalla hoy muestra más que eso a la vez.
 */
export function useEvaluatedMetrics(
  companyId: string | null,
  metricIds: string[],
  periodSpec: EvaluateMetricsPeriodSpec | null,
  // Contrato ampliado 2026-08-30: "forecast"/"budget" traen values_actual en
  // la misma respuesta para comparar sin un segundo request — default
  // "actual" preserva el comportamiento de siempre para todos los callers
  // existentes (AnnualGrid, CalculatedMetricsGrid, ReportSectionView).
  scenario: MetricScenario = "actual"
) {
  const ids = metricIds.slice(0, EVALUATE_METRICS_MAX_IDS);
  const idsKey = [...ids].sort().join(",");
  const periodKeyStr = periodSpec ? ("period" in periodSpec ? periodSpec.period : `${periodSpec.period_from}:${periodSpec.period_to}`) : null;

  const { data, isLoading, isError, error: queryError, refetch } = useQuery({
    queryKey: ["evaluate-metrics", companyId, idsKey, periodKeyStr, scenario] as const,
    queryFn: () => fetchEvaluatedMetrics(companyId!, ids, periodSpec!, scenario),
    enabled: !!companyId && ids.length > 0 && !!periodSpec,
    // Un solo reintento rápido: con los 3 por defecto el aviso de error tardaría varios segundos.
    retry: 1,
    retryDelay: 1000,
  });
  const skipped = data?.skipped ?? [];
  const serverFailed =
    ids.length > 0 && skipped.length > 0 && skipped.every((s) => s.reason === EVALUATE_SERVER_ERROR_REASON);

  return {
    values: data?.values ?? {},
    skipped: data?.skipped ?? [],
    metricMetadata: data?.metric_metadata ?? {},
    valuesActual: data?.values_actual,
    // Ausente si el servidor no lo manda: ningún consumidor marca nada en ese caso.
    hasSourceData: data?.has_source_data ?? {},
    loading: isLoading,
    error: isError || serverFailed,
    // Estado HTTP del fallo (401, 403, 5xx) o null si fue de red o no hubo fallo.
    errorStatus: serverFailed ? (data?.failedStatus ?? null) : errorStatus(queryError),
    retry: () => void refetch(),
  };
}
