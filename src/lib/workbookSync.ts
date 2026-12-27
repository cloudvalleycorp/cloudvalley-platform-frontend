import { hasOwn } from "@/lib/hasOwn";
import { API_BASE_URL } from "@/lib/apiConfig";
import { getWorkbook, postWorkbook } from "@/lib/workbookAnalysis";

// Actualización de planillas de Google, historial de cargas, retomar un análisis y corregir valores sueltos.
// Contrato backend 2026-10-27. Todo error trae { error, message }: se muestra `message` (ver WorkbookApiError).
export const RESYNC_WORKBOOK_URL = `${API_BASE_URL}/resync-workbook`;
export const SET_SYNC_TARGET_SETTINGS_URL = `${API_BASE_URL}/set-sync-target-settings`;
export const LIST_SYNC_TARGETS_URL = `${API_BASE_URL}/list-sync-targets`;
export const LIST_WORKBOOK_IMPORTS_URL = `${API_BASE_URL}/list-workbook-imports`;
export const UPDATE_RECORD_URL = `${API_BASE_URL}/update-record`;
export const DELETE_RECORD_URL = `${API_BASE_URL}/delete-record`;
export const LIST_RECORDS_URL = `${API_BASE_URL}/list-records`;

// ---------------------------------------------------------------------------
// Actualizar una planilla de Google ya cargada

export type SyncFrequency = "hourly" | "every_6_hours" | "daily" | "weekly" | "monthly" | "daily_fixed_hour" | "manual";
export type SyncTargetStatus = "active" | "needs_review" | "paused" | string;
export type LastSyncStatus = "updated" | "unchanged" | "needs_review" | "error" | "paused";

export type ReviewReason =
  | "labels_changed"
  | "period_format_changed"
  | "columns_changed"
  | "anchor_moved"
  | "anchor_missing"
  | "ambiguous_anchor"
  | "period_missing"
  | "period_moved"
  | "rows_dropped"
  | "empty_listing"
  | "empty_workbook"
  | "magnitude_changed"
  | "plan_failed";

// El backend aplana los extras de cada cambio: nombres agregados o quitados y un detalle de texto.
export type ReviewDiffItem = { sheet: string; kind: string; change: string; message: string; added?: string[]; removed?: string[]; detail?: string };
export type SyncReview = { reason: ReviewReason | string; message: string; diff: ReviewDiffItem[]; diff_total: number };

export type SyncTarget = {
  target_id: string;
  spreadsheet_id: string;
  file_name: string | null;
  include_sheets: string[] | null;
  sync_frequency: SyncFrequency;
  sync_hour_utc: number | null;
  next_sync_at: string | null;
  enabled: boolean;
  status: SyncTargetStatus;
  review: SyncReview | null;
  last_sync_at: string | null;
  last_sync_status: LastSyncStatus | null;
  last_sync_error: string | null;
  consecutive_failures: number;
  enabled_by_user_id?: string | null;
  enabled_at?: string | null;
  anchors: { sheet: string; kind: string; count: number }[];
  not_resyncable_total: number;
  resync_available: boolean;
  // Los usa la pantalla cuando el backend los manda; sin ellos se decide por el mensaje.
  account_id?: string | null;
  pause_code?: string | null;
  paused_by?: "user" | "system" | null;
};

export type ListSyncTargetsResponse = { targets: SyncTarget[]; truncated: boolean };

export function listSyncTargets(companyId: string, signal?: AbortSignal): Promise<ListSyncTargetsResponse> {
  return getWorkbook<ListSyncTargetsResponse>(LIST_SYNC_TARGETS_URL, { company_id: companyId }, signal);
}

export type SetSyncTargetSettingsRequest = {
  company_id: string;
  target_id: string;
  sync_frequency: SyncFrequency;
  sync_hour_utc?: number;
  enabled?: boolean;
};

// Responde el mismo objeto que list-sync-targets para ese destino.
export function setSyncTargetSettings(req: SetSyncTargetSettingsRequest, signal?: AbortSignal): Promise<SyncTarget> {
  return postWorkbook<SyncTarget>(SET_SYNC_TARGET_SETTINGS_URL, req, signal);
}

export type ManualValuePreserved = {
  period: string;
  metric_id: string;
  scenario?: string | null;
  reason: "manual_entry" | "edited_by_hand" | "other_source" | "deleted_by_hand" | "other_currency" | string;
  current_value: number | null;
  value_in_sheet: number | null;
};

export type ResyncRequest = { company_id: string; target_id?: string; spreadsheet_id?: string; dry_run?: boolean };

export type ResyncResponse = {
  status: "updated" | "unchanged" | "needs_review" | "preview";
  confirmation_id?: string;
  sync_target_id?: string;
  summary?: { created: number; updated: number; unchanged: number };
  skipped?: unknown[];
  skipped_total?: number;
  manual_value_preserved?: ManualValuePreserved[];
  manual_value_preserved_total?: number;
  skipped_partial?: { period: string; metric_id: string; [k: string]: unknown }[];
  skipped_partial_total?: number;
  cleared_in_source?: { period: string; metric_id: string; [k: string]: unknown }[];
  cleared_in_source_total?: number;
  not_resyncable?: { sheet?: string; kind?: string; reason?: string; message?: string; [k: string]: unknown }[];
  not_resyncable_total?: number;
  datasets?: { sheet: string; range: string; status: string; [k: string]: unknown }[];
  failed_datasets?: { sheet: string; range: string; connection_id: string; message: string }[];
  notes?: string[];
  unanchored_regions_ignored?: number;
  content_changed?: boolean;
  synced_at?: string;
  reason?: string;
  review?: SyncReview;
};

export function resyncWorkbook(req: ResyncRequest, signal?: AbortSignal): Promise<ResyncResponse> {
  return postWorkbook<ResyncResponse>(RESYNC_WORKBOOK_URL, req, signal);
}

// ---------------------------------------------------------------------------
// Historial de planillas cargadas

export type WorkbookImport = {
  confirmation_id: string;
  file_name: string | null;
  source: "excel" | "sheet" | null;
  include_sheets: string[] | null;
  status: string;
  finished_at: string | null;
  records_written: number;
  summary: { records?: { created: number; updated: number; unchanged: number; total: number }; created?: number; updated?: number; unchanged?: number; [k: string]: unknown };
  metrics_connected?: { metric_id: string; periods_loaded: number; first_period: string; last_period: string }[];
  metrics_connected_count?: number;
  metrics_created?: { metric_id: string; name: string }[];
  metrics_created_count?: number;
  undo_status: "partial" | "undone" | null;
  undoable: boolean;
  undo_blocked_reason: string | null;
  origin: "confirm" | "resync";
  triggered_by: "manual" | "schedule";
  // Solo admin u owner.
  spreadsheet_id?: string;
  account_id?: string;
  triggered_by_user_id?: string;
};

export type ListWorkbookImportsResponse = {
  imports: WorkbookImport[];
  truncated: boolean;
  next_before?: string | null;
  degraded?: boolean;
  warning?: string;
};

// `before` es un cursor opaco: se reenvía tal cual lo devolvió el backend.
export function listWorkbookImports(companyId: string, before?: string, signal?: AbortSignal): Promise<ListWorkbookImportsResponse> {
  return getWorkbook<ListWorkbookImportsResponse>(LIST_WORKBOOK_IMPORTS_URL, { company_id: companyId, before }, signal);
}

// ---------------------------------------------------------------------------
// Corregir o eliminar un valor suelto (owner o admin)

export type UpdateRecordRequest = { company_id: string; record_id: string; value: number; reason?: string };
export type UpdateRecordResponse = { record_id: string; changed: boolean; previous_value: number | null; value: number; audit_id: string | null; updated_at: string };

export function updateRecord(req: UpdateRecordRequest, signal?: AbortSignal): Promise<UpdateRecordResponse> {
  return postWorkbook<UpdateRecordResponse>(UPDATE_RECORD_URL, req, signal);
}

export type DeleteRecordRequest = { company_id: string; record_id: string; reason?: string };
export type DeleteRecordResponse = {
  deleted: boolean;
  already_deleted?: boolean;
  previous_value: number | null;
  audit_id: string | null;
  notes: { code: string; message: string }[];
};

export function deleteRecord(req: DeleteRecordRequest, signal?: AbortSignal): Promise<DeleteRecordResponse> {
  return postWorkbook<DeleteRecordResponse>(DELETE_RECORD_URL, req, signal);
}

// ---------------------------------------------------------------------------
// Frecuencias que se ofrecen (mínimo 1 hora). daily_fixed_hour pide hora local: se guarda en UTC.

export const FREQUENCY_OPTIONS: { value: SyncFrequency; label: string }[] = [
  { value: "manual", label: "Solo cuando yo lo pida" },
  { value: "hourly", label: "Cada hora" },
  { value: "every_6_hours", label: "Cada 6 horas" },
  { value: "daily", label: "Una vez por día" },
  { value: "daily_fixed_hour", label: "Todos los días a una hora" },
  { value: "weekly", label: "Una vez por semana" },
  { value: "monthly", label: "Una vez por mes" },
];

export function frequencyLabel(f: SyncFrequency | null | undefined): string {
  return FREQUENCY_OPTIONS.find((o) => o.value === f)?.label ?? "Solo cuando yo lo pida";
}

// Motivo por el que una actualización quedó en revisión, en lenguaje llano.
export const REVIEW_REASON_LABEL: Record<string, string> = {
  labels_changed: "Cambió el nombre de alguna fila o columna",
  period_format_changed: "Cambió el formato de los períodos",
  columns_changed: "Cambiaron las columnas",
  anchor_moved: "Los datos cambiaron de lugar en la hoja",
  anchor_missing: "No encontramos los datos donde estaban",
  ambiguous_anchor: "Ahora hay más de un lugar que podría ser el mismo dato",
  period_missing: "Falta la fila o columna de períodos",
  period_moved: "Los períodos cambiaron de lugar",
  rows_dropped: "La planilla tiene bastantes menos filas que antes",
  empty_listing: "El listado quedó vacío",
  empty_workbook: "La planilla quedó vacía",
  magnitude_changed: "Los valores cambiaron de magnitud respecto de lo cargado",
  plan_failed: "No pudimos armar la actualización con la estructura nueva",
};

export const PRESERVED_REASON_LABEL: Record<string, string> = {
  manual_entry: "lo has cargado a mano",
  edited_by_hand: "lo corregiste a mano",
  other_source: "viene de otra fuente",
  deleted_by_hand: "lo eliminaste a mano",
  other_currency: "viene en otra moneda",
  partial_month: "es un mes todavía incompleto",
};

// LEGACY_REMOVE_AFTER_MIGRATION: códigos viejos en español (el backend aún los manda en legacy_reason).
const LEGACY_PRESERVED_REASON: Record<string, string> = {
  carga_manual: "manual_entry",
  editado_a_mano: "edited_by_hand",
  otra_fuente: "other_source",
  borrado_a_mano: "deleted_by_hand",
  otra_moneda: "other_currency",
  mes_parcial: "partial_month",
};

/** Recibe el código viejo o el nuevo y devuelve el nuevo; uno desconocido se devuelve igual. */
export function normalizePreservedReason(code: string): string {
  return hasOwn(LEGACY_PRESERVED_REASON, code) ? LEGACY_PRESERVED_REASON[code] : code;
}

/** Texto de un motivo (viejo o nuevo), o undefined si no se conoce. */
export function preservedReasonLabel(code: string): string | undefined {
  const key = normalizePreservedReason(code);
  return hasOwn(PRESERVED_REASON_LABEL, key) ? PRESERVED_REASON_LABEL[key] : undefined;
}
