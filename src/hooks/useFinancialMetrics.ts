import { track } from "@/lib/analytics";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMembershipError } from "@/lib/membership";
import { assertOk, errorStatus as httpErrorStatus, retryUnlessClientError } from "@/lib/loadError";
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

/** Mensaje en español de un campo que el servidor rechazó. Nunca muestra claves internas ni códigos. */
export function describeRowError(name: string, period: string, reason: string | undefined, existingValue?: number | string | null): string {
  switch (reason) {
    case "ambiguous":
      return `${name} de ${period}: no sabemos cómo leer ese número. Escríbelo sin separador de miles (por ejemplo 1500) y guárdalo de nuevo.`;
    case "value_exists":
      return `${name} de ${period}: ya tenía un valor${existingValue !== undefined && existingValue !== null ? ` (${existingValue})` : ""}. Tu valor sigue sin guardar: toca Guardar cambios para reemplazarlo o Descartar para dejar el que está.`;
    default:
      return `${name} de ${period}: no se guardó porque el valor no es válido para esta métrica (por ejemplo, un número negativo donde no corresponde).`;
  }
}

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

/** Un valor que el servidor no guardó, con su etiqueta ("MRR de mar 2026") y el motivo ya redactado. */
// `recordId` viene en el row_error value_exists: con él la siguiente edición corrige el valor aunque list-records no responda.
export type RejectedValue = { inputKey: string; label: string; reason: string | undefined; message: string; recordId?: string };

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

  // Un fallo de list-metrics o de la lectura de privacidad no es "sin métricas" ni "métrica pública" (AUD-166, AUD-170):
  // lanza HttpError y la pantalla muestra el aviso con Reintentar (o va a /login con 401).
  assertOk(defsRes);
  assertOk(privacyRes);
  if (recordsRes.status === 401) assertOk(recordsRes);
  const defsData = await defsRes.json();
  const defs: FinancialMetricDef[] = Array.isArray(defsData?.metrics) ? defsData.metrics : [];
  const warnings: MetricClassWarning[] = Array.isArray(defsData?.warnings) ? defsData.warnings : [];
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
  const privacyData = await privacyRes.json();
  const list: { metric_id: string; is_public: boolean }[] = Array.isArray(privacyData?.privacy) ? privacyData.privacy : [];
  for (const p of list) privacy[p.metric_id] = p.is_public;

  return { metrics: mapped, entries, privacy, fundRequired, warnings, recordIds, recordIdsByCurrency, currencies, valuesByCurrency, recordMeta, recordMetaByCurrency, recordsFailed: !recordsRes.ok };
}

async function fetchImportLog(companyId: string): Promise<ImportLogEntry[]> {
  const res = await fetch(`${LIST_FINANCIAL_IMPORT_LOG_URL}?company_id=${encodeURIComponent(companyId)}`, {
    credentials: "include",
  });
  assertOk(res);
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
  const { data, isLoading: loading, isFetching: refreshing, isError, error, refetch } = useQuery({
    queryKey: dataQueryKey,
    queryFn: () => fetchFinancialData(companyId!, range),
    enabled: !!companyId,
    retry: retryUnlessClientError,
  });
  const loadErrorStatus = httpErrorStatus(error);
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
  // Si el historial de cargas falla, `logs` queda vacío pero `logsFailed` avisa que es desconocido, no "sin cargas".
  const { data: logs = [], isLoading: loadingLogs, isError: logsFailed } = useQuery({
    queryKey: logsQueryKey,
    queryFn: () => fetchImportLog(companyId!),
    enabled: !!companyId,
    retry: retryUnlessClientError,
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
   * POST submit-record de un período. `ok` es false si el envío falló (ya avisó, salvo el caso "not enabled": ver `notEnabled`).
   * `rejected` son los input_key que el servidor NO guardó (row_errors, o todos si no procesó ninguna fila): esos no
   * se pintan ni se dan por guardados (AUD-241). scenario por defecto "actual".
   */
  const submitValuesDetailed = async (
    periodStr: string,
    values: Record<string, number>,
    scenario: MetricScenario = "actual",
    currency: string | null = null
  ): Promise<{ ok: boolean; rejected: string[]; rejectedDetails: RejectedValue[] }> => {
    const failed = { ok: false, rejected: [] as string[], rejectedDetails: [] as RejectedValue[] };
    if (!companyId) return failed;
    // D-01: una métrica de dinero no se guarda sin moneda (el servidor la rechaza); se pide antes de enviar.
    const hasMoney = Object.keys(values).some((k) => metrics.find((m) => m.input_key === k)?.value_type === "money");
    if (hasMoney && !currency) {
      toast.error(CURRENCY_REQUIRED_MESSAGE);
      return failed;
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
          return failed;
        }
      }
      if (res.status === 400) {
        const data = await res.json().catch(() => ({}));
        if (data?.code === CURRENCY_REQUIRED_CODE || data?.error === CURRENCY_REQUIRED_CODE) {
          toast.error(CURRENCY_REQUIRED_MESSAGE);
          return failed;
        }
        toast.error(data?.error || "No pudimos guardar los datos. Revisa lo que has cargado y prueba de nuevo.");
        return failed;
      }
      if (await handleMembershipError(res)) return failed;
      setNotEnabled(false);
      const resBody = await res.json();
      const rowErrors: { field?: string; reason?: string; existing_value?: number | string | null; record_id?: string | null }[] = Array.isArray(resBody?.row_errors) ? resBody.row_errors : [];
      const sent = Object.keys(values);
      const processed = Number(resBody?.rows_processed) || 0;
      // Solo cuentan los errores de campos enviados en este lote.
      const sentErrors = rowErrors.filter((e) => typeof e.field === "string" && sent.includes(e.field));
      // Sin filas procesadas y sin errores el valor ya existía igual: es un guardado, no un rechazo.
      // Con errores y ninguna fila procesada no se da nada por guardado.
      const rejected =
        processed > 0 || rowErrors.length === 0
          ? sent.filter((k) => sentErrors.some((e) => e.field === k))
          : sent;
      const rejectedDetails: RejectedValue[] = [];
      for (const e of sentErrors) {
        const name = metrics.find((m) => m.input_key === e.field)?.name ?? "Un valor";
        const label = `${name} de ${periodLabel(periodStr)}`;
        rejectedDetails.push({ inputKey: e.field as string, label, reason: e.reason, message: describeRowError(name, periodLabel(periodStr), e.reason, e.existing_value), ...(typeof e.record_id === "string" && e.record_id ? { recordId: e.record_id } : {}) });
      }
      // El valor ya existía: se relee para que recordIds quede al día y la próxima edición vaya por la corrección.
      if (sentErrors.some((e) => e.reason === "value_exists")) await refresh();
      reloadLogs();
      if (processed > 0) track("data_loaded", { kind: "manual" });
      return { ok: true, rejected, rejectedDetails };
    } catch {
      toast.error("No pudimos guardar los datos. Revisa tu conexión y prueba de nuevo.");
      return failed;
    }
  };

  /** Igual que submitValuesDetailed pero devuelve solo si todo se guardó. */
  const submitValues = async (periodStr: string, values: Record<string, number>, scenario: MetricScenario = "actual", currency: string | null = null): Promise<boolean> => {
    const r = await submitValuesDetailed(periodStr, values, scenario, currency);
    // Un solo aviso con todo lo rechazado.
    if (r.rejectedDetails.length === 1) toast.error(r.rejectedDetails[0].message);
    else if (r.rejectedDetails.length > 1) toast.error(`No se guardaron ${r.rejectedDetails.length} valores: ${r.rejectedDetails.map((d) => d.label).join(", ")}.`);
    return r.ok && r.rejected.length === 0;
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
  const correctValue = async (periodStr: string, inputKey: string, value: number, opts: { silent?: boolean; recordId?: string; currency?: string | null; onError?: (message: string) => void; onUndo?: (offer: UndoOffer) => void; reason?: string; skipRefresh?: boolean } = {}): Promise<boolean> => {
    const recordId = opts.recordId ?? recordIds[periodStr]?.[inputKey];
    if (!companyId || !recordId) return false;
    try {
      const res = await updateRecord({ company_id: companyId, record_id: recordId, value, ...(opts.reason ? { reason: opts.reason } : {}) });
      // En un lote, quien llama recarga una sola vez al final (skipRefresh).
      if (!opts.skipRefresh) await refresh();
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
  const removeValue = async (periodStr: string, inputKey: string, opts: { silent?: boolean; recordId?: string; currency?: string | null; onError?: (message: string) => void; onUndo?: (offer: UndoOffer) => void; skipRefresh?: boolean } = {}): Promise<boolean> => {
    const recordId = opts.recordId ?? recordIds[periodStr]?.[inputKey];
    if (!companyId || !recordId) return false;
    try {
      const res = await deleteRecord({ company_id: companyId, record_id: recordId });
      if (!opts.skipRefresh) reload();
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
      const message = err instanceof Error ? err.message : "No pudimos eliminar el valor. Prueba de nuevo.";
      if (opts.onError) opts.onError(message);
      else toast.error(message);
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
    logsFailed,
    /** list-metrics, la privacidad o una sesión vencida fallaron: no hay métricas confiables que mostrar. */
    isError: isError && !data,
    errorStatus: loadErrorStatus,
    retry: () => void refetch(),
    submitValues,
    submitValuesDetailed,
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
