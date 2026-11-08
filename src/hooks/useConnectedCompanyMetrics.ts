import { useQuery } from "@tanstack/react-query";
import {
  LIST_FINANCIAL_METRICS_URL,
  LIST_FINANCIAL_RECORDS_URL,
  type FinancialMetricDef,
} from "@/lib/financialData";
import { buildEntriesFromRecords } from "@/lib/metricPeriod";
import { toMetricDef, type MetricDef } from "@/lib/metrics";

type PeriodRange = { from: string; to: string };

type Result = {
  metrics: MetricDef[];
  entries: Record<string, Record<string, number>>;
  forbidden: boolean;
  // Fecha en que cambiaron los datos por última vez, solo si el servidor la informa (nunca se inventa).
  updatedAt: string | null;
};

// Usa data_updated_at si el servidor lo manda; si no, la fecha más reciente de updated_at entre los registros.
// Si ninguno viene, null: no se muestra fecha.
export function latestUpdate(top: unknown, records: Record<string, unknown>[]): string | null {
  if (typeof top === "string" && top) return top;
  let best: string | null = null;
  for (const r of records) {
    const u = r.updated_at;
    if (typeof u === "string" && u && (best === null || Date.parse(u) > Date.parse(best))) best = u;
  }
  return best;
}

async function fetchConnectedCompanyMetrics(companyId: string, range: PeriodRange): Promise<Result> {
  const qs = `?company_id=${encodeURIComponent(companyId)}`;
  const [defsRes, recordsRes] = await Promise.all([
    fetch(`${LIST_FINANCIAL_METRICS_URL}${qs}`, { credentials: "include" }),
    fetch(`${LIST_FINANCIAL_RECORDS_URL}${qs}&from=${range.from}&to=${range.to}`, { credentials: "include" }),
  ]);

  if (defsRes.status === 403 || recordsRes.status === 403) {
    return { metrics: [], entries: {}, forbidden: true, updatedAt: null };
  }

  let defs: FinancialMetricDef[] = [];
  if (defsRes.ok) {
    const data = await defsRes.json();
    defs = Array.isArray(data?.metrics) ? data.metrics : [];
  }
  // list-metrics no filtra las métricas soft-deleted (active: false) — bug
  // de backend reportado 2026-08-09, se filtra acá para no mostrarle al
  // inversor una métrica que el founder ya eliminó.
  const mapped = defs.filter((d) => d.active !== false).map(toMetricDef);

  // El servidor omite las métricas no publicadas: no llegan ni como null ni
  // como undefined, directamente no están en la respuesta.
  let entries: Record<string, Record<string, number>> = {};
  let updatedAt: string | null = null;
  if (recordsRes.ok) {
    const data = await recordsRes.json();
    const records: Record<string, unknown>[] = Array.isArray(data?.records) ? data.records : [];
    entries = buildEntriesFromRecords(mapped, records);
    updatedAt = latestUpdate(data?.data_updated_at, records);
  }

  return { metrics: mapped, entries, forbidden: false, updatedAt };
}

/**
 * Read-only counterpart of useFinancialMetrics, for a fund member viewing a
 * CONNECTED company's public metrics — not the company's own owner/member.
 * list-metrics/list-records ya devuelven solo las métricas publicadas para
 * este tipo de usuario (el servidor omite las no publicadas), por eso no hay
 * interruptor de privacidad, envío ni historial de cargas: no se escribe nada.
 */
export function useConnectedCompanyMetrics(companyId: string | null, range: PeriodRange) {
  const { data, isLoading } = useQuery({
    queryKey: ["connected-company-metrics", companyId, range.from, range.to],
    queryFn: () => fetchConnectedCompanyMetrics(companyId!, range),
    enabled: !!companyId,
  });

  return {
    metrics: data?.metrics ?? [],
    entries: data?.entries ?? {},
    loading: isLoading,
    forbidden: data?.forbidden ?? false,
    updatedAt: data?.updatedAt ?? null,
  };
}
