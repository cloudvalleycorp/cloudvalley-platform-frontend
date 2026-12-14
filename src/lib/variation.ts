import { percentChange } from "@/lib/metrics";
import { formatNumber } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";

// F.4 (D96): "variación" siempre dice contra qué período compara. Regla única para Dashboard y ficha del fondo:
// se compara contra el MES CALENDARIO ANTERIOR al del dato mostrado. Si ese mes no tiene dato no se inventa nada:
// se compara contra el último dato anterior y se rotula con su mes; si tampoco hay, se omite.

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-01" -> "2025-12". */
export function previousCalendarPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "2026-09" -> "septiembre". Con `withYearIfNot`, agrega el año cuando difiere de ese año: "diciembre 2025". */
export function periodName(period: string, withYearIfNot?: number): string {
  const [y, m] = period.split("-").map(Number);
  const name = MONTHS[m - 1] ?? period;
  return withYearIfNot !== undefined && y !== withYearIfNot ? `${name} ${y}` : name;
}

/** "vs. septiembre": el rótulo de una variación contra `comparedPeriod`. */
export function variationLabel(comparedPeriod: string, readingPeriod: string): string {
  const readingYear = Number(readingPeriod.split("-")[0]);
  return `vs. ${periodName(comparedPeriod, readingYear)}`;
}

/** Valor absoluto con el formato de numeración de la startup: un decimal si hay fracción (12,3), ninguno si es cero (640). */
export function formatChangePercent(change: number, numberFormat: NumberFormat | null = null): string {
  return formatNumber(Math.round(Math.abs(change) * 10) / 10, numberFormat, 1);
}

/** Un cambio que al redondear a un decimal es 0,0 no es un aumento ni una baja (INV-22). */
export const roundsToNoChange = (change: number): boolean => Math.round(Math.abs(change) * 10) === 0;

/**
 * Delta de una variación para StatTile. Un cambio que al redondear a un decimal es 0,0 es "Sin cambios" y no lleva flecha:
 * una flecha hacia arriba junto a "0,0%" se lee como un aumento (INV-22). Sin comparación: sin flecha.
 */
export function variationDelta(change: number | null, label: string | null, numberFormat: NumberFormat | null = null): { text: string; trend?: "up" | "down" } {
  if (change === null || label === null) return { text: "Sin comparación" };
  if (roundsToNoChange(change)) return { text: `Sin cambios ${label}` };
  return { text: `${formatChangePercent(change, numberFormat)}% ${label}`, trend: change > 0 ? "up" : "down" };
}

export type Comparison = { change: number | null; comparedPeriod: string | null; label: string | null };

const hasValue = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Variación del dato de `period` en `series` ({ "YYYY-MM": valor }). Mes anterior si tiene dato; si no, el último
 * dato anterior (rotulado con su mes); si no hay ninguno, sin variación.
 */
export function compareWithPrevious(series: Record<string, number | null | undefined>, period: string): Comparison {
  const current = series[period];
  if (!hasValue(current)) return { change: null, comparedPeriod: null, label: null };
  const calendar = previousCalendarPeriod(period);
  let compared: string | null = hasValue(series[calendar]) ? calendar : null;
  if (!compared) {
    const earlier = Object.keys(series)
      .filter((p) => p < period && hasValue(series[p]))
      .sort();
    compared = earlier.length ? earlier[earlier.length - 1] : null;
  }
  if (!compared) return { change: null, comparedPeriod: null, label: null };
  const change = percentChange(current, series[compared] as number);
  return { change, comparedPeriod: compared, label: change === null ? null : variationLabel(compared, period) };
}

/** Último mes completo ("YYYY-MM"): el mes anterior al de `now`. */
export function lastCompletePeriod(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
