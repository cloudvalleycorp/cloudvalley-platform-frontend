import { aiCreditFailureFromBody, type CreditAudience } from "@/lib/aiCredits";
import { API_BASE_URL } from "@/lib/apiConfig";
import type { ManualRegion, PeriodScenario, ReadWorkbookSource, WorkbookLocale } from "@/lib/workbookIngest";

// analyze-workbook / confirm-workbook (contrato backend 2026-10).
export const ANALYZE_WORKBOOK_URL = `${API_BASE_URL}/analyze-workbook`;
export const CONFIRM_WORKBOOK_URL = `${API_BASE_URL}/confirm-workbook`;
export const UNDO_WORKBOOK_IMPORT_URL = `${API_BASE_URL}/undo-workbook-import`;
export const GET_WORKBOOK_ANALYSIS_URL = `${API_BASE_URL}/get-workbook-analysis`;

// Hasta ~150 s en libros grandes: no se corta del lado cliente antes de eso.
export const ANALYZE_TIMEOUT_MS = 160_000;

export type FindingConcern = { code: string; message: string; severity: "review" | "info" };
export type RegionRef = { region_id: string; sheet: string; range: string };

export type FindingBase = {
  finding_id: string;
  region_ref: RegionRef;
  confidence: number;
  confidence_basis: string;
  needs_confirmation: boolean;
  concerns: FindingConcern[];
  question?: string;
  source: "deterministic" | "deterministic+ai";
  summary?: string;
};

// Un valor sin dato trae su motivo: `issue_message` ya viene en español para mostrar tal cual.
export type SeriesRowIssue = "uncomputed" | "not_numeric" | "ambiguous_number" | "ambiguous_period";
export type SeriesRow = {
  period: string | null;
  period_label: string;
  value: number | null;
  cell: string;
  formula?: string;
  issue?: SeriesRowIssue | string;
  issue_message?: string;
};
export type SeriesMetric = {
  label: string;
  suggested_metric_id: string | null;
  match_basis: "exact" | "ai" | null;
  scenario: PeriodScenario | null;
  rows: SeriesRow[];
};
export type SeriesFinding = FindingBase & {
  kind: "series";
  period_axis: "columns" | "rows" | "column_named";
  period_format?: string;
  metrics: SeriesMetric[];
  excluded_rows?: ExcludedRows[];
};
export type ScalarFinding = FindingBase & {
  kind: "scalar";
  label: string;
  value: number | null;
  cell: string;
  formula?: string;
  period: { proposed: string | null; reason: string };
  suggested_metric_id: string | null;
};
// Valor de un mes ya calculado por el backend a partir de las celdas.
export type MonthlyValue = {
  period: string;
  value: number;
  rows: number;
  partial?: boolean;
  partial_reason?: "current_month" | "few_rows" | "mes_en_curso" | "pocas_filas";   // los dos últimos: LEGACY_REMOVE_AFTER_MIGRATION
};
export type Recommendation = { metric_id: string; absolute: boolean; reason: string; name?: string; unit?: string };
export type KpiMissing = { metric_id: string; suggested_name: string; suggested_unit?: string; suggested_value_type?: string; suggested_category?: string };
// El KPI existe pero no recibe valores (se calcula solo): se ofrece crear uno de carga con otro id.
export type KpiNotAssignable = {
  metric_id: string;
  metric_name?: string;
  reason: "calculated" | "no_input_key" | "calculada" | "sin_input_key";   // los dos últimos: LEGACY_REMOVE_AFTER_MIGRATION
  message?: string;
  suggested_name: string;
  suggested_unit?: string;
  suggested_value_type?: string;
  suggested_category?: string;
  suggested_metric_id: string;
};
export type DatasetAggregation = {
  // Estable por (zona + etiqueta): es lo que se referencia al decidir.
  proposal_id?: string;
  aggregation: "sum" | "count" | "count_distinct" | "average";
  field: string | null;
  label: string;
  filters?: unknown;
  preview?: { period: string; value: number }[];
  monthly?: MonthlyValue[];
  // true si también está en proposed_metrics (se guarda al aceptar).
  is_proposed?: boolean;
  recommended?: Recommendation;
  kpi_missing?: KpiMissing;
  kpi_not_assignable?: KpiNotAssignable;
  priority?: "primary" | "secondary";
  has_negative_values?: boolean;
  // Suma que deja afuera, por ejemplo, los cancelados o reembolsados de una columna de estado.
  excludes?: { field: string; values: string[] };
  reasons?: string[];
};
// `label` ya viene en español. `rows` son los números de fila de la planilla (en totales).
export type ExcludedRows = { reason: string; count: number; label?: string; rows?: number[]; legacy_reason?: string };
export type DatasetFinding = FindingBase & {
  kind: "dataset";
  row_count: number;
  date_column: string | null;
  amount_columns: string[];
  filter_columns: string[];
  suggested_aggregations: DatasetAggregation[];
  proposed_metrics?: { proposal_id?: string; label: string; metric_id: string; absolute: boolean; reason: string; monthly: MonthlyValue[] }[];
  rows_used?: number;
  excluded_rows?: ExcludedRows[];
  partial_rule?: string;
  currency_detected?: string | null;
};
export type Finding = SeriesFinding | ScalarFinding | DatasetFinding;

export type AnalyzeSheetInfo = { name: string; state: "visible" | "hidden" | "very_hidden"; included: boolean };

export type AnalyzeWorkbookResponse = {
  analysis_id: string;
  status: "completed" | "partial";
  cached: boolean;
  // Huella del catálogo de métricas con el que se analizó: si cambia antes de guardar, confirm-workbook pide re-analizar.
  catalog_hash?: string;
  include_sheets?: string[];
  sheets: AnalyzeSheetInfo[];
  findings: Finding[];
  unresolved: unknown[];
  sheet_relations?: string[];
  ai?: { status: "completed" | "skipped" | "failed"; reason?: string; error?: { code: string; retryable: boolean; message: string } };
  warnings: string[];
  totals: { findings: number; findings_needing_confirmation: number; by_kind?: Record<string, number>; unresolved: number };
};

export type AnalyzeWorkbookRequest = {
  company_id: string;
  locale?: WorkbookLocale;
  include_sheets?: string[];
  manual_regions?: ManualRegion[];
  use_ai?: boolean;
  force?: boolean;
} & ReadWorkbookSource;

export type PercentScale = "percent" | "fraction";

export type DecisionOverrides =
  | { metrics: { label: string; metric_id: string | null; scenario?: PeriodScenario }[]; year?: number; percent_scale?: PercentScale }
  | { metric_id: string; period: string; percent_scale?: PercentScale }
  | DatasetOverrides
  | { period?: string; field_keys?: Record<string, string>; create_aggregations?: { label: string; metric_id: string; name?: string }[] };

// Listado: qué cálculo mensual va a qué métrica, qué meses quedan afuera y si se guardan las filas.
export type DatasetOverrides = {
  monthly_metrics: { proposal_id?: string; label: string; metric_id: string; absolute: boolean; combine?: "sum"; percent_scale?: PercentScale }[];
  exclude_periods?: string[];
  overwrite_partial?: boolean;
  store_rows?: boolean;
};

export type FindingDecision = {
  finding_id: string;
  action: "accept" | "edit" | "skip";
  overrides?: DecisionOverrides;
};

export type ConfirmWorkbookRequest = {
  company_id: string;
  analysis_id: string;
  decisions: FindingDecision[];
  include_sheets?: string[];
  dry_run?: boolean;
  account_id?: string;
  catalog_hash?: string;
};

export type RecordsSummary = { created: number; updated: number; unchanged: number; total: number };
export type OverwrittenValue = { period: string; metric_id: string; previous: number | null; new: number | null; cell?: string; partial?: boolean; finding_id?: string };
// Un mes incompleto que pisaría un valor ya cargado: el backend no lo hace sin autorización.
export type PartialOverwrite = { finding_id: string; period: string; metric_id: string; previous: number | null; new: number | null };

export type ConfirmWorkbookResponse = {
  status: string;
  idempotent?: boolean;
  confirmation_id?: string;
  summary: { records: RecordsSummary; [k: string]: unknown };
  metrics_connected?: { metric_id: string; periods_loaded: number; first_period: string; last_period: string; scenarios: string[] }[];
  datasets?: { finding_id: string; sheet: string; range: string; rows: number; status: string; rows_processed?: number; rows_rejected?: number; reason?: string }[];
  overwritten?: OverwrittenValue[];
  overwritten_total?: number;
  partial_overwrites?: PartialOverwrite[];
  skipped?: unknown[];
  skipped_total?: number;
  rejected?: unknown[];
  kpi_coverage?: { covered: string[]; missing: string[] };
  kpi_message?: string;
  metrics_created?: { metric_id: string; name: string; finding_id: string }[];
  notes?: string[];
  [k: string]: unknown;
};

// El backend manda { error, message }. Se muestra siempre `message`; `code`
// decide la acción (re-analizar, pedir una decisión, renombrar un campo).
export class WorkbookApiError extends Error {
  status: number;
  code: string;
  detail: Record<string, unknown>;
  constructor(status: number, code: string, message: string, detail: Record<string, unknown> = {}) {
    super(message);
    this.name = "WorkbookApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
  get retryable(): boolean {
    // Un 5xx es del servidor y suele pasar: se puede reintentar. Un 4xx pide cambiar algo.
    return this.status >= 500 || this.code === "network";
  }
  get needsReanalysis(): boolean {
    return ["analysis_mismatch", "workbook_changed", "selection_mismatch", "analysis_not_found", "workbook_not_read", "analysis_changed"].includes(this.code);
  }
}

// S-D5: `audience` es la salida del rol de quien hace el pedido (creditAudience(role, is_owner), igual que usePlatformAgent) para el
// aviso de consultas de IA. Sin rol conocido se usa "member", que no promete la salida del dueño.
export function postWorkbook<T>(url: string, body: unknown, signal?: AbortSignal, audience?: CreditAudience): Promise<T> {
  return requestWorkbook<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, signal, audience);
}

// Lecturas del flujo de planillas (GET con query): mismo manejo de errores { error, message } que los POST.
export function getWorkbook<T>(url: string, params: Record<string, string | undefined>, signal?: AbortSignal): Promise<T> {
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined)).toString();
  return requestWorkbook<T>(`${url}${query ? `?${query}` : ""}`, { method: "GET" }, signal);
}

async function requestWorkbook<T>(url: string, init: RequestInit, signal?: AbortSignal, audience: CreditAudience = "member"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, credentials: "include", signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new WorkbookApiError(0, "network", "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as ({ error?: unknown; message?: unknown } & Record<string, unknown>) | null;
    // El bloqueo premium trae `code` estable (en `error` va la frase): ese código decide la pantalla.
    // D99: consultas de IA agotados o sin verificar. El código decide; 503 es reintentable.
    const creditFailure = aiCreditFailureFromBody(data, audience);
    if (creditFailure) throw new WorkbookApiError(res.status, creditFailure.code, creditFailure.message, data ?? {});
    const premiumCode = typeof data?.code === "string" && (data.code === "ai_feature_locked" || data.code === "feature_check_failed") ? data.code : null;
    const code = premiumCode ?? (typeof data?.error === "string" ? data.error : `http_${res.status}`);
    const fallback =
      res.status === 403 ? "Solo el dueño de la startup puede hacer esto." : "No pudimos completar la operación. Prueba de nuevo en un minuto.";
    throw new WorkbookApiError(res.status, code, typeof data?.message === "string" && data.message ? data.message : fallback, data ?? {});
  }
  return (await res.json()) as T;
}

export function analyzeWorkbook(req: AnalyzeWorkbookRequest, signal?: AbortSignal, audience?: CreditAudience): Promise<AnalyzeWorkbookResponse> {
  return postWorkbook<AnalyzeWorkbookResponse>(ANALYZE_WORKBOOK_URL, req, signal, audience);
}

export function confirmWorkbook(req: ConfirmWorkbookRequest, signal?: AbortSignal, audience?: CreditAudience): Promise<ConfirmWorkbookResponse> {
  return postWorkbook<ConfirmWorkbookResponse>(CONFIRM_WORKBOOK_URL, req, signal, audience);
}

// Un valor que la carga escribió y que el deshacer no pudo tocar porque cambió después.
export type UndoSkipped = {
  metric_id: string | null;
  period: string | null;
  scenario?: string | null;
  reason: string;
  current_value: number | null;
  imported_value: number | null;
  previous_value: number | null;
};
// Cosas que el deshacer no revierte: listados guardados, estado del período y métricas creadas por la carga.
export type UndoNotReverted = { kind: "raw_rows" | "dataset_connection" | "report_status" | "calculated_metric" | string; id: string | null; reason: string };

export type UndoWorkbookRequest = { company_id: string; import_log_id: string; dry_run?: boolean; reason?: string };
export type UndoWorkbookResponse = {
  import_log_id: string;
  status: "undone" | "partial" | "preview";
  dry_run: boolean;
  restored: number;
  deleted: number;
  skipped: UndoSkipped[];
  skipped_total: number;
  not_reverted: UndoNotReverted[];
  not_reverted_total: number;
  remaining_total: number;
  idempotent: boolean;
  undone_at: string | null;
};

// Deshacer una carga: con dry_run:true solo calcula qué volvería atrás.
export function undoWorkbookImport(req: UndoWorkbookRequest, signal?: AbortSignal): Promise<UndoWorkbookResponse> {
  return postWorkbook<UndoWorkbookResponse>(UNDO_WORKBOOK_IMPORT_URL, req, signal);
}

// Un hallazgo que pide confirmación exige decisión explícita; el resto se
// acepta por defecto. Nunca se da por buena una sugerencia dudosa en silencio.
export function missingDecisionIds(findings: Finding[], decisions: ReadonlyMap<string, FindingDecision>): string[] {
  return findings.filter((f) => f.needs_confirmation && !decisions.has(f.finding_id)).map((f) => f.finding_id);
}

export function buildDecisions(findings: Finding[], answered: ReadonlyMap<string, FindingDecision>): FindingDecision[] {
  return findings.flatMap((f) => {
    const d = answered.get(f.finding_id);
    if (d) return [d];
    return f.needs_confirmation ? [] : [{ finding_id: f.finding_id, action: "accept" as const }];
  });
}

// Un valor null trae su motivo: se muestra "sin dato", nunca 0.
export function rowDisplay(row: SeriesRow): string {
  return row.value == null ? "Sin dato" : String(row.value);
}

export function sheetsToInclude(sheets: AnalyzeSheetInfo[], chosen: ReadonlySet<string>): string[] {
  return sheets.filter((s) => chosen.has(s.name)).map((s) => s.name);
}

// Hojas ocultas vienen desmarcadas; el usuario decide si entran.
export function defaultSelectedSheets(sheets: { name: string; state: string }[]): Set<string> {
  return new Set(sheets.filter((s) => s.state === "visible").map((s) => s.name));
}
