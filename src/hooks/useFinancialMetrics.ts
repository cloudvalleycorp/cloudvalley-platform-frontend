import { track } from "@/lib/analytics";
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
  CURRENCY_REQUIRED_CODE,
  CURRENCY_REQUIRED_MESSAGE,
  MANUAL_FORM_DISABLED_CODE,
  MANUAL_FORM_PAUSED_MESSAGE,
  type SubmitTextOutcome,
  type FinancialMetricDef,
  type ImportLogEntry,
  type MetricClassWarning,
  type MetricScenario,
} from "@/lib/financialData";
import { updateRecord, deleteRecord } from "@/lib/workbookSync";
import { WorkbookApiError } from "@/lib/workbookAnalysis";
import { NOT_YOURS_MESSAGE } from "@/lib/memberPermissions";
import { toMetricDef, type MetricDef } from "@/lib/metrics";
import { periodKey, buildEntriesFromRecords } from "@/lib/metricPeriod";
import { periodLabel } from "@/lib/workbookDecisions";
import { authorNames } from "@/lib/recordHistory";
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
  // Id del documento de cada valor cargado: período -> input_key -> id. Lo piden update-record y delete-record.
  recordIds: Record<string, Record<string, string>>;
  // Con varias monedas en el mismo período y métrica: período -> input_key -> { USD: id, none: id } (record_ids_by_currency).
  recordIdsByCurrency: Record<string, Record<string, Record<string, string>>>;
  // Moneda del valor cargado: período -> input_key -> código ISO (null = cargado sin moneda). Sale de record_meta.
  currencies: Record<string, Record<string, string | null>>;
  // Con varias monedas en un mismo período y métrica, list-records deja el valor en null y trae cada uno acá:
  // período -> input_key -> { USD: 10, none: 5 } ("none" = sin moneda).
  valuesByCurrency: Record<string, Record<string, Record<string, number>>>;
  // Origen de cada valor cargado: período -> input_key -> { origin, submitted_by_user_id, submitted_at }. El investor no los recibe.
  recordMeta: Record<string, Record<string, RecordMeta>>;
  // Con varias monedas en la misma celda: período -> input_key -> moneda ("none" = sin moneda) -> origen, autor y fecha.
  // Opcional en el servidor: sin él la sublínea de cada moneda queda como antes.
  recordMetaByCurrency: Record<string, Record<string, Record<string, RecordMeta>>>;
  // list-records no respondió bien: los valores cargados son desconocidos, no "sin dato".
  recordsFailed: boolean;
};

export type RecordMeta = {
  origin: string | null;
  submitted_by_user_id: string | null;
  submitted_at: string | null;
  // Quién corrigió el valor por última vez y cuándo (D70). El investor no lo recibe.
  edited_by_user_id: string | null;
  edited_at: string | null;
  // Nombres que resuelve el servidor junto a cada id (opcionales: un servidor viejo no los manda).
  submitted_by_name?: string | null;
  edited_by_name?: string | null;
};

/** Dato para abrir el historial de un valor recién corregido o eliminado (aviso "Deshacer"). */
// `label` ("CAC de oct 2026") se fija al ofrecer el deshacer, con el período del cambio y no el vigente después.
export type UndoOffer = { inputKey: string; recordId: string; currency: string | null; label: string; valueType: string | null };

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
  let recordIds: Record<string, Record<string, string>> = {};
  const currencies: FinancialData["currencies"] = {};
  const valuesByCurrency: FinancialData["valuesByCurrency"] = {};
  const recordIdsByCurrency: FinancialData["recordIdsByCurrency"] = {};
  const recordMeta: FinancialData["recordMeta"] = {};
  const recordMetaByCurrency: FinancialData["recordMetaByCurrency"] = {};
  if (recordsRes.ok) {
    const data = await recordsRes.json();
    const records: Record<string, unknown>[] = Array.isArray(data?.records) ? data.records : [];
    entries = buildEntriesFromRecords(mapped, records);
    if (data?.record_ids && typeof data.record_ids === "object") recordIds = data.record_ids as Record<string, Record<string, string>>;
    const meta = data?.record_meta;
    if (meta && typeof meta === "object") {
      for (const [period, byKey] of Object.entries(meta as Record<string, Record<string, { currency?: string | null; origin?: string | null; submitted_by_user_id?: string | null; submitted_at?: string | null; edited_by_user_id?: string | null; edited_at?: string | null; submitted_by_name?: string | null; edited_by_name?: string | null }>>)) {
        for (const [key, m] of Object.entries(byKey ?? {})) {
          (currencies[period] ??= {})[key] = m?.currency ?? null;
          (recordMeta[period] ??= {})[key] = {
            origin: typeof m?.origin === "string" ? m.origin : null,
            submitted_by_user_id: typeof m?.submitted_by_user_id === "string" ? m.submitted_by_user_id : null,
            submitted_at: typeof m?.submitted_at === "string" ? m.submitted_at : null,
            edited_by_user_id: typeof m?.edited_by_user_id === "string" ? m.edited_by_user_id : null,
            edited_at: typeof m?.edited_at === "string" ? m.edited_at : null,
            ...authorNames(m),
          };
        }
      }
    }
    const metaMulti = data?.record_meta_by_currency;
    if (metaMulti && typeof metaMulti === "object") {
      for (const [period, byKey] of Object.entries(metaMulti as Record<string, Record<string, Record<string, { origin?: string | null; submitted_by_user_id?: string | null; submitted_at?: string | null; edited_by_user_id?: string | null; edited_at?: string | null; submitted_by_name?: string | null; edited_by_name?: string | null }>>>)) {
        for (const [key, byCur] of Object.entries(byKey ?? {})) {
          for (const [cur, m] of Object.entries(byCur ?? {})) {
            ((recordMetaByCurrency[period] ??= {})[key] ??= {})[cur] = {
              origin: typeof m?.origin === "string" ? m.origin : null,
              submitted_by_user_id: typeof m?.submitted_by_user_id === "string" ? m.submitted_by_user_id : null,
              submitted_at: typeof m?.submitted_at === "string" ? m.submitted_at : null,
              edited_by_user_id: typeof m?.edited_by_user_id === "string" ? m.edited_by_user_id : null,
              edited_at: typeof m?.edited_at === "string" ? m.edited_at : null,
              ...authorNames(m),
            };
          }
        }
      }
    }
    const idsMulti = data?.record_ids_by_currency;
    if (idsMulti && typeof idsMulti === "object") {
      for (const [period, byKey] of Object.entries(idsMulti as Record<string, Record<string, Record<string, string>>>)) {
        for (const [key, byCur] of Object.entries(byKey ?? {})) {
          if (byCur && Object.keys(byCur).length > 1) (recordIdsByCurrency[period] ??= {})[key] = byCur;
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

  return { metrics: mapped, entries, privacy, fundRequired, warnings, recordIds, recordIdsByCurrency, currencies, valuesByCurrency, recordMeta, recordMetaByCurrency, recordsFailed: !recordsRes.ok };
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
  const recordIds = data?.recordIds ?? {};
  const recordIdsByCurrency = data?.recordIdsByCurrency ?? {};
  const currencies = data?.currencies ?? {};
  const valuesByCurrency = data?.valuesByCurrency ?? {};
  const recordMeta = data?.recordMeta ?? {};
  const recordMetaByCurrency = data?.recordMetaByCurrency ?? {};
  const recordsFailed = data?.recordsFailed ?? false;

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

  /** POST submit-financial-record for one período. Returns false on failure (already toasted, except the "not enabled" case — see `notEnabled`). scenario default "actual" (comportamiento idéntico a siempre). */
  const submitValues = async (
    periodStr: string,
    values: Record<string, number>,
    scenario: MetricScenario = "actual",
    currency: string | null = null
  ): Promise<boolean> => {
    if (!companyId) return false;
    // D-01: una métrica de dinero no se guarda sin moneda (el servidor la rechaza); se pide antes de enviar.
    const hasMoney = Object.keys(values).some((k) => metrics.find((m) => m.input_key === k)?.value_type === "money");
    if (hasMoney && !currency) {
      toast.error(CURRENCY_REQUIRED_MESSAGE);
      return false;
    }
    try {
      const res = await fetch(SUBMIT_FINANCIAL_RECORD_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: companyId,
          period: periodStr,
          ...(scenario !== "actual" ? { scenario } : {}),
          ...(hasMoney && currency ? { currency } : {}),
          ...values,
        }),
      });
      if (res.status === 403) {
        // La pausa de la carga manual se reconoce por `code`, no por el texto del mensaje.
        const data = await res.clone().json().catch(() => ({}));
        if (data?.code === MANUAL_FORM_DISABLED_CODE) {
          setNotEnabled(true);
          toast.error(MANUAL_FORM_PAUSED_MESSAGE);
          return false;
        }
      }
      if (res.status === 400) {
        const data = await res.json().catch(() => ({}));
        if (data?.code === CURRENCY_REQUIRED_CODE || data?.error === CURRENCY_REQUIRED_CODE) {
          toast.error(CURRENCY_REQUIRED_MESSAGE);
          return false;
        }
        toast.error(data?.error || "No pudimos guardar los datos. Revisa lo que has cargado y prueba de nuevo.");
        return false;
      }
      if (await handleMembershipError(res)) return false;
      setNotEnabled(false);
      const resBody = await res.json();
      if (Array.isArray(resBody?.row_errors)) {
        for (const e of resBody.row_errors) toast.error(`${e.field}: ${e.reason}`);
      }
      reloadLogs();
      if (Number(resBody?.rows_processed) > 0) track("data_loaded", { kind: "manual" });
      return true;
    } catch {
      toast.error("No pudimos guardar los datos. Revisa tu conexión y prueba de nuevo.");
      return false;
    }
  };

  /**
   * Carga un valor nuevo con el texto tal cual se escribió y su moneda (submit-record). No avisa en pantalla:
   * devuelve el resultado para que la fila lo muestre junto al campo. Si se guardó, espera la recarga del valor antes
   * de devolver (la fila no dice "Guardado" hasta que el valor se ve); si la recarga falla lo informa en `refreshFailed`.
   */
  const submitText = async (periodStr: string, inputKey: string, text: string | number, currency: string | null): Promise<SubmitTextOutcome> => {
    if (!companyId) return { status: "error", message: "No encontramos tu startup. Vuelve a iniciar sesión." };
    const outcome = await submitRecordText({ companyId, period: periodStr, inputKey, text, currency });
    if (outcome.status === "forbidden" && outcome.code === MANUAL_FORM_DISABLED_CODE) setNotEnabled(true);
    if (outcome.status === "saved") {
      setNotEnabled(false);
      reloadLogs();
      const refreshed = await refresh();
      return refreshed ? outcome : { ...outcome, refreshFailed: true };
    }
    return outcome;
  };

  const makeOffer = (periodStr: string, inputKey: string, recordId: string, currency?: string | null): UndoOffer => {
    const def = metrics.find((m) => m.input_key === inputKey);
    return {
      inputKey,
      recordId,
      currency: currency !== undefined ? currency : (currencies[periodStr]?.[inputKey] ?? null),
      label: `${def?.name ?? "Valor"} de ${periodLabel(periodStr)}`,
      valueType: def?.value_type ?? null,
    };
  };

  /** Corrige un valor ya cargado (update-record): conserva su origen y deja auditoría. Devuelve false si falló (ya avisó). `recordId` permite corregir un valor que acaba de informar submit-record (value_exists). */
  const correctValue = async (periodStr: string, inputKey: string, value: number, opts: { silent?: boolean; recordId?: string; currency?: string | null; onError?: (message: string) => void; onUndo?: (offer: UndoOffer) => void; reason?: string } = {}): Promise<boolean> => {
    const recordId = opts.recordId ?? recordIds[periodStr]?.[inputKey];
    if (!companyId || !recordId) return false;
    try {
      const res = await updateRecord({ company_id: companyId, record_id: recordId, value, ...(opts.reason ? { reason: opts.reason } : {}) });
      await refresh();
      reloadLogs();
      if (!opts.silent) {
        if (res.changed && opts.onUndo) {
          const offer = makeOffer(periodStr, inputKey, recordId, opts.currency);
          toast.success("Valor corregido.", { action: { label: "Deshacer", onClick: () => opts.onUndo?.(offer) } });
        } else {
          toast.success(res.changed ? "Valor corregido." : "El valor ya estaba así.");
        }
      }
      return true;
    } catch (err) {
      // Sin permiso del equipo el servidor responde 403: se dice quién lo gestiona, no un error genérico.
      const message =
        err instanceof WorkbookApiError && err.status === 403
          ? NOT_YOURS_MESSAGE
          : err instanceof Error
            ? err.message
            : "No pudimos corregir el valor. Prueba de nuevo.";
      if (opts.onError) opts.onError(message);
      else toast.error(message);
      return false;
    }
  };

  /** Elimina un valor cargado (delete-record). Un valor ya eliminado cuenta como éxito. */
  const removeValue = async (periodStr: string, inputKey: string, opts: { silent?: boolean; recordId?: string; currency?: string | null; onUndo?: (offer: UndoOffer) => void } = {}): Promise<boolean> => {
    const recordId = opts.recordId ?? recordIds[periodStr]?.[inputKey];
    if (!companyId || !recordId) return false;
    try {
      const res = await deleteRecord({ company_id: companyId, record_id: recordId });
      reload();
      reloadLogs();
      if (!opts.silent) {
        if (opts.onUndo) {
          const offer = makeOffer(periodStr, inputKey, recordId, opts.currency);
          toast.success("Valor eliminado.", { action: { label: "Deshacer", onClick: () => opts.onUndo?.(offer) } });
        } else {
          toast.success("Valor eliminado.");
        }
      }
      for (const n of res.notes ?? []) toast.message(n.message);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No pudimos eliminar el valor. Prueba de nuevo.");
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
      if (res.status === 503) {
        // El cambio quedó escrito pero el servidor no pudo confirmar que el fondo deje de verla: se relee lo real y se avisa.
        toast.error("No pudimos confirmar el cambio de privacidad. Se recomienda reintentar en unos segundos: hasta entonces el fondo puede seguir viendo la métrica.");
        void queryClient.invalidateQueries({ queryKey: dataQueryKey });
        return;
      }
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
    correctValue,
    removeValue,
    recordIds,
    recordIdsByCurrency,
    currencies,
    valuesByCurrency,
    recordMeta,
    recordMetaByCurrency,
    recordsFailed,
    applyLocalEntry,
    togglePrivacy,
    inputKeyByMetricId,
    reload,
    reloadLogs,
  };
}
