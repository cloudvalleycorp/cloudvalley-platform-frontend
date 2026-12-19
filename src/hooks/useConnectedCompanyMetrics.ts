import { useQuery } from "@tanstack/react-query";
import {
  LIST_FINANCIAL_METRICS_URL,
  LIST_FINANCIAL_RECORDS_URL,
  type FinancialMetricDef,
} from "@/lib/financialData";
import { buildEntriesFromRecords } from "@/lib/metricPeriod";
import { currenciesFromRecordMeta, type ValueCurrencies } from "@/lib/valueCurrency";
import { toMetricDef, type MetricDef } from "@/lib/metrics";

type PeriodRange = { from: string; to: string };

export type ShareMode = "live" | "fixed" | "mixed";

/** D79: `share_mode` y `sent_at` del lado fondo. Solo valores válidos; cualquier otra cosa es "sin dato". */
export function readShareInfo(...sources: unknown[]): { shareMode: ShareMode | null; sentAt: string | null } {
  for (const src of sources) {
    const d = src as { share_mode?: unknown; sent_at?: unknown } | null | undefined;
    const mode = d?.share_mode;
    if (mode === "live" || mode === "fixed" || mode === "mixed") {
      return { shareMode: mode, sentAt: typeof d?.sent_at === "string" && d.sent_at ? d.sent_at : null };
    }
  }
  return { shareMode: null, sentAt: null };
}

type Result = {
  metrics: MetricDef[];
  entries: Record<string, Record<string, number>>;
  // Moneda de cada valor (período -> clave -> moneda o null si se cargó sin moneda). Vacío si el servidor no la informa.
  currencies: ValueCurrencies;
  forbidden: boolean;
  // Fecha en que cambiaron los datos por última vez, solo si el servidor la informa (nunca se inventa).
  updatedAt: string | null;
  // Modo del reporte compartido: en "fixed" y "mixed" el fondo ve la versión enviada, no el dato vivo.
  shareMode: ShareMode | null;
  sentAt: string | null;
  // true si alguna de las dos lecturas falló: un valor ausente no se puede dar por "sin dato".
  loadFailed?: boolean;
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
    return { metrics: [], entries: {}, currencies: {}, forbidden: true, updatedAt: null, shareMode: null, sentAt: null };
  }

  let defs: FinancialMetricDef[] = [];
  let defsData: unknown = null;
  if (defsRes.ok) {
    const data = await defsRes.json();
    defsData = data;
    defs = Array.isArray(data?.metrics) ? data.metrics : [];
  }
  // list-metrics no filtra las métricas soft-deleted (active: false) — bug
  // de backend reportado 2026-08-09, se filtra acá para no mostrarle al
  // inversor una métrica que el founder ya eliminó.
  const mapped = defs.filter((d) => d.active !== false).map(toMetricDef);

  // El servidor omite las métricas no publicadas: no llegan ni como null ni
  // como undefined, directamente no están en la respuesta.
  let entries: Record<string, Record<string, number>> = {};
  let currencies: ValueCurrencies = {};
  let updatedAt: string | null = null;
  let recordsData: unknown = null;
  if (recordsRes.ok) {
    const data = await recordsRes.json();
    recordsData = data;
    const records: Record<string, unknown>[] = Array.isArray(data?.records) ? data.records : [];
    entries = buildEntriesFromRecords(mapped, records);
    updatedAt = latestUpdate(data?.data_updated_at, records);
    currencies = currenciesFromRecordMeta(data?.record_meta);
  }

  const { shareMode, sentAt } = readShareInfo(recordsData, defsData);
  return { metrics: mapped, entries, currencies, forbidden: false, updatedAt, shareMode, sentAt, loadFailed: !defsRes.ok || !recordsRes.ok };
}

/**
 * Read-only counterpart of useFinancialMetrics, for a fund member viewing a
 * CONNECTED company's public metrics — not the company's own owner/member.
 * list-metrics/list-records ya devuelven solo las métricas publicadas para
 * este tipo de usuario (el servidor omite las no publicadas), por eso no hay
 * interruptor de privacidad, envío ni historial de cargas: no se escribe nada.
 */
export function useConnectedCompanyMetrics(companyId: string | null, range: PeriodRange, reloadKey = 0) {
  // reloadKey: quien muestra "Reintentar" lo sube para forzar un pedido nuevo (otra clave de caché).
  const { data, isLoading, isError } = useQuery({
    queryKey: ["connected-company-metrics", companyId, range.from, range.to, reloadKey],
    queryFn: () => fetchConnectedCompanyMetrics(companyId!, range),
    enabled: !!companyId,
  });

  return {
    metrics: data?.metrics ?? [],
    entries: data?.entries ?? {},
    currencies: data?.currencies ?? {},
    loading: isLoading,
    forbidden: data?.forbidden ?? false,
    updatedAt: data?.updatedAt ?? null,
    shareMode: data?.shareMode ?? null,
    sentAt: data?.sentAt ?? null,
    loadFailed: isError || (data?.loadFailed ?? false),
  };
}
