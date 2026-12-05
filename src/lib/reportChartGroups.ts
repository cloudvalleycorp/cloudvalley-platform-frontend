// Agrupado de KPIs por unidad para los gráficos del reporte (opción A aprobada):
// un gráfico por unidad, para no mezclar escalas. Lo usan el PDF y la app, así
// que las dos muestran los mismos grupos.

// "$" y "USD" son la misma unidad: comparten gráfico.
export function unitGroupKey(unit: string | null): string {
  if (unit === "$" || unit === "USD") return "USD";
  if (unit === "%") return "%";
  return unit && unit.trim() ? unit : "Sin unidad";
}

export type UnitGroup<T> = { key: string; items: T[] };

// Agrupa por unidad conservando el orden de aparición.
export function groupByUnit<T extends { unit: string | null }>(items: T[]): UnitGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = unitGroupKey(item.unit);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()].map(([key, list]) => ({ key, items: list }));
}

// Rótulo del gráfico de montos (grupo "USD"). La unidad "USD" de la definición no dice la moneda: el rótulo sale de
// la moneda de cada valor con dato (código, null = sin moneda, undefined = no se sabe). Solo con una única moneda
// conocida en todos los valores se rotula con su código; si no, se dice qué pasa, sin inventar una (B8-02).
export type MoneySeriesLike = { spark: (number | null)[]; sparkCurrencies?: (string | null | undefined)[] };

export function moneyGroupLabel(items: MoneySeriesLike[]): string {
  const codes = new Set<string>();
  let hasNone = false; // algún valor se cargó sin moneda (null)
  let hasUnknown = false; // de algún valor no se sabe la moneda (undefined): no se afirma nada de él
  for (const item of items) {
    item.spark.forEach((v, i) => {
      if (v == null) return;
      const c = item.sparkCurrencies?.[i];
      if (c) codes.add(c);
      else if (c === null) hasNone = true;
      else hasUnknown = true;
    });
  }
  if (codes.size > 1) return "Montos en varias monedas";
  if (codes.size === 1) {
    if (hasNone) return "Montos, algunos sin moneda";
    return hasUnknown ? "Montos" : [...codes][0];
  }
  return hasNone && !hasUnknown ? "Montos sin moneda" : "Montos";
}

// Color de cada serie, por posición dentro de su grupo. Misma paleta en PDF y app.
export const SERIES_COLORS = ["#B8402B", "#165ECA", "#5A5A70", "#147B72"];

export function seriesColor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length];
}
