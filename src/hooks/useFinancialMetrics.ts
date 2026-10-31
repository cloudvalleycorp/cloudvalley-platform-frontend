import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMembershipError } from "@/lib/membership";
import {
  LIST_FINANCIAL_METRICS_URL,
  LIST_FINANCIAL_RECORDS_URL,
  LIST_FINANCIAL_METRIC_PRIVACY_URL,
  UPDATE_FINANCIAL_METRIC_PRIVACY_URL,
  LIST_FINANCIAL_IMPORT_LOG_URL,
  SUBMIT_FINANCIAL_RECORD_URL,
  submitRecordText,
  type SubmitTextOutcome,
  type FinancialMetricDef,
  type ImportLogEntry,
  type MetricClassWarning,
  type MetricScenario,
} from "@/lib/financialData";
import { toMetricDef, type MetricDef } from "@/lib/metrics";
import { periodKey, buildEntriesFromRecords } from "@/lib/metricPeriod";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

type PeriodRange = { from: string; to: string };

type FinancialData = {
  metrics: MetricDef[];
  entries: Record<string, Record<string, number>>;
  privacy: Record<string, boolean>;
  fundRequired: FundRequiredMetricRow[];
  // Conflicto real: 2+ métricas propias comparten standard_key (ver
  // financialData.ts). Backend ya arma el agrupamiento y, cuando puede, una
  // sugerencia de source_role — no se recalcula client-side.
  warnings: MetricClassWarning[];
  // Moneda del valor cargado: período -> input_key -> código ISO (null = cargado sin moneda). Sale de record_meta.
  currencies: Record<string, Record<string, string | null>>;
  // Con varias monedas en un mismo período y métrica, list-records deja el valor en null y trae cada uno acá:
  // período -> input_key -> { USD: 10, none: 5 } ("none" = sin moneda).
  valuesByCurrency: Record<string, Record<string, Record<string, number>>>;
};

async function fetchFinancialData(companyId: string, range: PeriodRange): Promise<FinancialData> {
  const qs = `?company_id=${encodeURIComponent(companyId)}`;
  const recordsQs = `${qs}&from=${range.from}&to=${range.to}`;
  const [defsRes, recordsRes, privacyRes] = await Promise.all([
    fetch(`${LIST_FINANCIAL_METRICS_URL}${qs}`, { credentials: "include" }),
    fetch(`${LIST_FINANCIAL_RECORDS_URL}${recordsQs}`, { credentials: "include" }),
    fetch(`${LIST_FINANCIAL_METRIC_PRIVACY_URL}${qs}`, { credentials: "include" }),
  ]);

  let defs: FinancialMetricDef[] = [];
  let warnings: MetricClassWarning[] = [];
  if (defsRes.ok) {
    const data = await defsRes.json();
    defs = Array.isArray(data?.metrics) ? data.metrics : [];
    warnings = Array.isArray(data?.warnings) ? data.warnings : [];
  }
  // Contrato ampliado 2026-08-16: list-metrics ahora también trae filas
  // origin="fund_required" (metric_id null, no son MetricDefinition propias
  // todavía) mezcladas con el catálogo — se parten ANTES de mapear con
  // toMetricDef, que asume una métrica real.
  const ownDefs = defs.filter((d) => d.origin !== "fund_required");
  const fundRequiredDefs = defs.filter((d) => d.origin === "fund_required");
  // list-metrics no filtra las métricas soft-deleted (active: false) — bug
  // de backend reportado 2026-08-09, se filtra acá para que "Eliminar" no
  // deje la métrica visible en ningún lado.
  const mapped = ownDefs.filter((d) => d.active !== false).map(toMetricDef);
  const fundRequired: FundRequiredMetricRow[] = fundRequiredDefs.map((d) => ({
    requirement_id: d.requirement_id ?? "",
    source_fund_id: d.source_fund_id ?? "",
    source_fund_name: d.source_fund_name ?? "",
    is_mandatory: !!d.is_mandatory,
    linked_own_metric_id: d.linked_own_metric_id ?? null,
    compliance_status: d.compliance_status ?? "unfulfilled",
    name: d.name,
    description: d.description ?? null,
    why_it_matters: d.why_it_matters ?? null,
    unit: d.unit ?? "",
    value_type: d.value_type ?? "count",
    periodicity: d.periodicity ?? "monthly",
  }));

  let entries: Record<string, Record<string, number>> = {};
  const currencies: FinancialData["currencies"] = {};
  const valuesByCurrency: FinancialData["valuesByCurrency"] = {};
  if (recordsRes.ok) {
    const data = await recordsRes.json();
    const records: Record<string, unknown>[] = Array.isArray(data?.records) ? data.records : [];
    entries = buildEntriesFromRecords(mapped, records);
    const meta = data?.record_meta;
    if (meta && typeof meta === "object") {
      for (const [period, byKey] of Object.entries(meta as Record<string, Record<string, { currency?: string | null }>>)) {
        for (const [key, m] of Object.entries(byKey ?? {})) {
          (currencies[period] ??= {})[key] = m?.currency ?? null;
        }
      }
    }
    const multi = data?.records_by_currency;
    if (multi && typeof multi === "object") {
      for (const [period, byKey] of Object.entries(multi as Record<string, Record<string, Record<string, number>>>)) {
        for (const [key, byCur] of Object.entries(byKey ?? {})) {
          // Solo los casos con 2+ monedas: con una sola, el valor ya viene en `records`.
          if (byCur && Object.keys(byCur).length > 1) (valuesByCurrency[period] ??= {})[key] = byCur;
        }
      }
    }
  }

  const privacy: Record<string, boolean> = {};
  if (privacyRes.ok) {
    const data = await privacyRes.json();
    const list: { metric_id: string; is_public: boolean }[] = Array.isArray(data?.privacy) ? data.privacy : [];
    for (const p of list) privacy[p.metric_id] = p.is_public;
  }

  return { metrics: mapped, entries, privacy, fundRequired, warnings, currencies, valuesByCurrency };
}

async function fetchImportLog(companyId: string): Promise<ImportLogEntry[]> {
  const res = await fetch(`${LIST_FINANCIAL_IMPORT_LOG_URL}?company_id=${encodeURIComponent(companyId)}`, {
    credentials: "include",
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.logs) ? data.logs : [];
}

/**
 * CAPA: Services / API Layer del Growth Tracker — habla con el catálogo real
 * (lib/financialData.ts) y expone acciones (submitValues, togglePrivacy) a la
 * Presentation Layer. Mismo patrón que useConnectedCompanyMetrics.ts,
 * useSharedFinancialReports.ts, useRawFieldValues.ts, useMetricReportData.ts.
 *
 * Data layer for all Growth Tracker categories (Revenue, Cash & Efficiency,
 * Acquisition, Retention, and any custom ones), backed by the GCP financial
 * data module. Drives InputsPanel/CalculatedMetricsGrid/AnnualGrid/
 * MetricInfoSheet.
 */
export function useFinancialMetrics(companyId: string | null, range: PeriodRange) {
  const queryClient = useQueryClient();
  const [notEnabled, setNotEnabled] = useState(false);

  const dataQueryKey = ["financial-metrics", companyId, range.from, range.to] as const;
  const { data, isLoading: loading, isFetching: refreshing } = useQuery({
    queryKey: dataQueryKey,
    queryFn: () => fetchFinancialData(companyId!, range),
    enabled: !!companyId,
  });
  const metrics = data?.metrics ?? [];
  const entries = data?.entries ?? {};
  const privacy = data?.privacy ?? {};
  const fundRequired = data?.fundRequired ?? [];
  const warnings = data?.warnings ?? [];
  const currencies = data?.currencies ?? {};
  const valuesByCurrency = data?.valuesByCurrency ?? {};

  const logsQueryKey = ["financial-import-log", companyId] as const;
  const { data: logs = [], isLoading: loadingLogs } = useQuery({
    queryKey: logsQueryKey,
    queryFn: () => fetchImportLog(companyId!),
    enabled: !!companyId,
  });

  const inputKeyByMetricId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of metrics) {
      if (m.metric_type === "input" && m.input_key) map[m.id] = m.input_key;
    }
    return map;
  }, [metrics]);

  const reload = () => queryClient.invalidateQueries({ queryKey: dataQueryKey });
  /** Vuelve a pedir los valores al servidor y espera la respuesta. false si la recarga falló. */
  const refresh = async (): Promise<boolean> => {
    try {
      await queryClient.refetchQueries({ queryKey: dataQueryKey }, { throwOnError: true });
      return true;
    } catch {
      return false;
    }
  };
  const reloadLogs = () => queryClient.invalidateQueries({ queryKey: logsQueryKey });

  /**
   * Carga un valor nuevo con el texto tal cual se escribió y su moneda (submit-record). No avisa en pantalla:
   * devuelve el resultado para que la fila lo muestre junto al campo. Si se guardó, espera la recarga del valor antes
   * de devolver (la fila no dice "Guardado" hasta que el valor se ve); si la recarga falla lo informa en `refreshFailed`.
   */
  const submitText = async (periodStr: string, inputKey: string, text: string | number, currency: string | null): Promise<SubmitTextOutcome> => {
    if (!companyId) return { status: "error", message: "No encontramos tu startup. Volvé a iniciar sesión." };
    const outcome = await submitRecordText({ companyId, period: periodStr, inputKey, text, currency });
    if (outcome.status === "saved") {
      setNotEnabled(false);
      reloadLogs();
      const refreshed = await refresh();
      return refreshed ? outcome : { ...outcome, refreshFailed: true };
    }
    return outcome;
  };

  /** POST submit-financial-record for one período. Returns false on failure (already toasted, except the "not enabled" case — see `notEnabled`). scenario default "actual" (comportamiento idéntico a siempre). */
  const submitValues = async (
    periodStr: string,
    values: Record<string, number>,
    scenario: MetricScenario = "actual"
  ): Promise<boolean> => {
    if (!companyId) return false;
    try {
      const res = await fetch(SUBMIT_FINANCIAL_RECORD_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: companyId,
          period: periodStr,
          ...(scenario !== "actual" ? { scenario } : {}),
          ...values,
        }),
      });
      if (res.status === 400) {
        const data = await res.json().catch(() => ({}));
        const msg: string = data?.error ?? "";
        if (/manual_form/i.test(msg) || /habilitad/i.test(msg)) {
          // Antes no mostraba ningún toast acá, solo el banner persistente
          // (ver MetricsExplorerTab.tsx) — pero ese banner vive arriba de la
          // grilla, fuera de vista si el founder está parado en una
          // categoría/fila más abajo (encontrado en vivo 2026-09-03,
          // "Team" > Headcount). El valor tipeado no se guarda igual, pero
          // ahora al menos hay una señal inmediata en el momento del intento.
          setNotEnabled(true);
          toast.error("Todavía no tenés el formulario manual habilitado. Pedile a CloudValley que lo active para tu startup.");
          return false;
        }
        toast.error(msg || "Solicitud inválida");
        return false;
      }
      if (await handleMembershipError(res)) return false;
      setNotEnabled(false);
      const resBody = await res.json();
      if (Array.isArray(resBody?.row_errors)) {
        for (const e of resBody.row_errors) toast.error(`${e.field}: ${e.reason}`);
      }
      reloadLogs();
      return true;
    } catch {
      toast.error("No se pudieron guardar los datos");
      return false;
    }
  };

  const applyLocalEntry = (metricId: string, month: number, year: number, value: number) => {
    queryClient.setQueryData<FinancialData>(dataQueryKey, (prev) =>
      prev
        ? {
            ...prev,
            entries: {
              ...prev.entries,
              [metricId]: { ...(prev.entries[metricId] ?? {}), [periodKey(month, year)]: value },
            },
          }
        : prev
    );
  };

  const togglePrivacy = async (metricId: string, next: boolean) => {
    if (!companyId) return;
    queryClient.setQueryData<FinancialData>(dataQueryKey, (prev) =>
      prev ? { ...prev, privacy: { ...prev.privacy, [metricId]: next } } : prev
    );
    try {
      const res = await fetch(UPDATE_FINANCIAL_METRIC_PRIVACY_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, metric_id: metricId, is_public: next }),
      });
      if (await handleMembershipError(res)) {
        queryClient.setQueryData<FinancialData>(dataQueryKey, (prev) =>
          prev ? { ...prev, privacy: { ...prev.privacy, [metricId]: !next } } : prev
        );
      }
    } catch {
      toast.error("No se pudo actualizar la privacidad");
      queryClient.setQueryData<FinancialData>(dataQueryKey, (prev) =>
        prev ? { ...prev, privacy: { ...prev.privacy, [metricId]: !next } } : prev
      );
    }
  };

  return {
    metrics,
    entries,
    privacy,
    fundRequired,
    warnings,
    loading,
    refreshing,
    notEnabled,
    logs,
    loadingLogs,
    submitValues,
    submitText,
    refresh,
    currencies,
    valuesByCurrency,
    applyLocalEntry,
    togglePrivacy,
    inputKeyByMetricId,
    reload,
    reloadLogs,
  };
}
