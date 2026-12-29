// Shared period-key helpers used by Growth Tracker (Metrics.tsx),
// useFinancialMetrics, and the read-only investor metrics view — kept in one
// place so the "y-m" key format used to index `entries` stays consistent
// everywhere.

export const MONTH_LABELS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export const periodKey = (m: number, y: number) => `${y}-${m}`;

export const prevMonth = (m: number, y: number) => (m === 1 ? { m: 12, y: y - 1 } : { m: m - 1, y });

export const toPeriodString = (m: number, y: number) => `${y}-${String(m).padStart(2, "0")}`;

export function parsePeriodString(period: string): { y: number; m: number } {
  const [y, m] = period.split("-").map(Number);
  return { y, m };
}

/**
 * The {from, to} bound (YYYY-MM strings, for list-records' optional from/to
 * params) covering `monthsBack` months before `period` through `period`
 * itself — the window a caller needs to safely evaluate SUMLAST/AVGLAST/YTD
 * for whatever period is currently in view, without fetching a company's
 * entire history on every load.
 */
export function periodRange(period: { month: number; year: number }, monthsBack: number): { from: string; to: string } {
  let m = period.month;
  let y = period.year;
  for (let i = 0; i < monthsBack; i++) {
    const p = prevMonth(m, y);
    m = p.m;
    y = p.y;
  }
  return { from: toPeriodString(m, y), to: toPeriodString(period.month, period.year) };
}

/**
 * Shared by useFinancialMetrics, useConnectedCompanyMetrics, and the report
 * preview: turns list-records' flat { period, ...fields } rows into the
 * { metric_id: { "y-m": value } } shape every metrics view indexes against.
 * Fields absent or null are skipped identically (no invented 0s).
 */
export function buildEntriesFromRecords(
  inputDefs: { id: string; input_key: string | null }[],
  records: Record<string, unknown>[]
): Record<string, Record<string, number>> {
  const entries: Record<string, Record<string, number>> = {};
  for (const def of inputDefs) {
    if (!def.input_key) continue;
    for (const rec of records) {
      const v = rec[def.input_key];
      const period = rec.period;
      if (typeof v !== "number" || typeof period !== "string") continue;
      const { y, m } = parsePeriodString(period);
      entries[def.id] ??= {};
      entries[def.id][periodKey(m, y)] = v;
    }
  }
  return entries;
}

/** ?month=AAAA-MM válido y no futuro -> { month, year }. Cualquier otro valor -> null (se usa el mes en curso). */
export function parseMonthParam(value: string | null, now: Date = new Date()): { month: number; year: number } | null {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  const [year, month] = value.split("-").map(Number);
  if (year * 12 + month > now.getFullYear() * 12 + now.getMonth() + 1) return null;
  return { month, year };
}

export type MonthParamKind = "ok" | "invalid" | "future" | "too_old";

/**
 * Clasifica ?month=AAAA-MM para quien necesita decir por qué se ignora: "invalid" (formato roto), "future" (mes que todavía no
 * empezó), "too_old" (más viejo que `oldest`, el mes más antiguo que se puede elegir) u "ok". Aparte de parseMonthParam, que
 * solo devuelve el mes o null y usa Metrics.tsx.
 */
export function classifyMonthParam(
  value: string | null,
  now: Date,
  oldest: { month: number; year: number },
): MonthParamKind {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return "invalid";
  const [year, month] = value.split("-").map(Number);
  const index = year * 12 + month;
  if (index > now.getFullYear() * 12 + now.getMonth() + 1) return "future";
  if (index < oldest.year * 12 + oldest.month) return "too_old";
  return "ok";
}

/** Cuántos meses hacia atrás (contando el actual) se pueden elegir en la ficha del fondo. */
export const MAX_SELECTABLE_MONTHS = 36;

/** El mes más antiguo elegible: MAX_SELECTABLE_MONTHS meses contando el actual. */
export function oldestSelectableMonth(now: Date): { month: number; year: number } {
  const d = new Date(now.getFullYear(), now.getMonth() - (MAX_SELECTABLE_MONTHS - 1), 1);
  return { month: d.getMonth() + 1, year: d.getFullYear() };
}

const MONTH_NAMES_LONG = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** { month: 10, year: 2026 } -> "octubre 2026". */
export function monthLongLabel(period: { month: number; year: number }): string {
  return `${MONTH_NAMES_LONG[period.month - 1]} ${period.year}`;
}

/** Cantidad de meses de `a` a `b` (b posterior: positivo). */
export function monthsBetween(a: { month: number; year: number }, b: { month: number; year: number }): number {
  return (b.year - a.year) * 12 + (b.month - a.month);
}
