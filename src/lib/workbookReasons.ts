import { hasOwn } from "@/lib/hasOwn";
// Códigos de motivo de las filas excluidas al leer planillas (excluded_rows[].reason, skipped[].reason).
// Nombres finales definidos por el backend (que además envía legacy_reason con el código viejo).

export type ExcludedRowReason =
  | "missing_date"
  | "missing_amount"
  | "missing_event"
  | "ambiguous_date"
  | "invalid_amount"
  | "formula_without_value"
  | "missing_period"
  | "total_row";

// LEGACY_REMOVE_AFTER_MIGRATION: códigos viejos en español que el backend desplegado aún envía.
const LEGACY_EXCLUDED_ROW_REASON: Record<string, ExcludedRowReason> = {
  sin_fecha: "missing_date",
  sin_monto: "missing_amount",
  sin_evento: "missing_event",
  fecha_ambigua: "ambiguous_date",
  monto_invalido: "invalid_amount",
  formula_sin_valor: "formula_without_value",
  sin_periodo: "missing_period",
  fila_de_total: "total_row",
};

export type PartialReason = "current_month" | "few_rows";

// LEGACY_REMOVE_AFTER_MIGRATION: motivos de mes parcial en español (el backend desplegado y los análisis guardados aún los traen).
const LEGACY_PARTIAL_REASON: Record<string, PartialReason> = {
  mes_en_curso: "current_month",
  pocas_filas: "few_rows",
};

/** Recibe el motivo de mes parcial viejo o el nuevo y devuelve el nuevo; uno que no conoce se devuelve igual. */
export function normalizePartialReason(code: string): string {
  return hasOwn(LEGACY_PARTIAL_REASON, code) ? LEGACY_PARTIAL_REASON[code] : code;
}

/** Recibe el código viejo o el nuevo y devuelve el nuevo; un código que no conoce se devuelve igual. */
export function normalizeExcludedRowReason(code: string): string {
  return hasOwn(LEGACY_EXCLUDED_ROW_REASON, code) ? LEGACY_EXCLUDED_ROW_REASON[code] : code;
}

export type SkippedReason = "no_assigned_kpi" | "no_destination" | "excluded_period" | "missing_period" | "missing_value" | "total_row";

// LEGACY_REMOVE_AFTER_MIGRATION: códigos viejos de skipped[].reason.
const LEGACY_SKIPPED_REASON: Record<string, SkippedReason> = {
  sin_kpi_asignado: "no_assigned_kpi",
  sin_destino: "no_destination",
  periodo_excluido: "excluded_period",
  sin_periodo: "missing_period",
  sin_valor: "missing_value",
  fila_total: "total_row",
  fila_de_total: "total_row",
};

/** Recibe el motivo de una fila omitida, viejo o nuevo, y devuelve el nuevo; uno desconocido se devuelve igual. */
export function normalizeSkippedReason(code: string): string {
  return hasOwn(LEGACY_SKIPPED_REASON, code) ? LEGACY_SKIPPED_REASON[code] : code;
}
