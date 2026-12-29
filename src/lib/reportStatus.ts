import { hasOwn } from "@/lib/hasOwn";
// Estado del período (report_status.status). Los nombres nuevos están en inglés;
// el backend desplegado antes de la migración aún envía los valores viejos.
// Esta es la única fuente de normalización: los lectores nunca comparan contra el valor viejo.

export type ReportStatus = "reported" | "pending" | "with_errors";

// LEGACY_REMOVE_AFTER_MIGRATION: valores viejos del backend (retirar cuando los datos y la API estén migrados).
const LEGACY_REPORT_STATUS: Record<string, ReportStatus> = {
  reportado: "reported",
  pendiente: "pending",
  con_errores: "with_errors",
};

const REPORT_STATUS_VALUES: readonly string[] = ["reported", "pending", "with_errors"];

/** Recibe el valor viejo o el nuevo y devuelve el nuevo. Un valor desconocido devuelve null. */
export function normalizeReportStatus(value: unknown): ReportStatus | null {
  if (typeof value !== "string") return null;
  if (REPORT_STATUS_VALUES.includes(value)) return value as ReportStatus;
  return hasOwn(LEGACY_REPORT_STATUS, value) ? LEGACY_REPORT_STATUS[value] : null;
}

/** Normaliza el estado de cada entrada; un estado desconocido se conserva tal cual (no se vuelve "pending"): la pantalla lo muestra como "Sin dato". */
export function normalizeReportStatusEntries<T extends { status: unknown }>(
  entries: T[],
): (Omit<T, "status"> & { status: ReportStatus })[] {
  return entries.map((e) => ({ ...e, status: (normalizeReportStatus(e.status) ?? e.status) as ReportStatus }));
}
