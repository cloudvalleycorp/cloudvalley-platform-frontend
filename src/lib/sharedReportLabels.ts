import { MONTH_LABELS, parsePeriodString } from "@/lib/metricPeriod";

const NBSP = String.fromCharCode(160); // espacio de no separación (U+00A0)

// "2026-11" -> "Nov 2026" con ese espacio: mes y año nunca quedan en líneas distintas.
// Un período ilegible se devuelve tal cual, nunca un mes inventado.
export function periodLabel(period: string): string {
  const { y, m } = parsePeriodString(period);
  const month = MONTH_LABELS[m - 1];
  return month && Number.isFinite(y) ? `${month}${NBSP}${y}` : period;
}

// Opción del selector de updates: nombre y período, para distinguir el historial de un vistazo.
export function reportOptionLabel(r: { name: string; period: string | null }): string {
  return r.period ? `${r.name} · ${periodLabel(r.period)}` : r.name;
}

const PERIOD_RE = /^\d{4}-\d{1,2}$/;
const sortable = (p: string) => p.replace(/^(\d{4})-(\d)$/, "$1-0$2");

/** Período más reciente con dato compartido: series con valor numérico y updates publicados con período. Sin dato, null (nunca un mes inventado). */
export function latestSharedPeriod(
  entries: Record<string, Record<string, number | null | undefined> | undefined> | null | undefined,
  reports: { period: string | null }[],
): string | null {
  let last: string | null = null;
  const consider = (p: string) => {
    if (!PERIOD_RE.test(p)) return;
    if (last === null || sortable(p) > sortable(last)) last = p;
  };
  for (const series of Object.values(entries ?? {})) {
    for (const [p, v] of Object.entries(series ?? {})) if (typeof v === "number" && Number.isFinite(v)) consider(p);
  }
  for (const r of reports) if (r.period) consider(r.period);
  return last;
}
