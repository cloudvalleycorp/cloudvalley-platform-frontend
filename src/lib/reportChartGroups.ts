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

// Dentro de una misma unidad, una serie cuyo máximo no llega a 1/8 del máximo del grupo quedaría plana contra el cero:
// va a un gráfico aparte, con su propio eje.
export const SMALL_SCALE_RATIO = 8;

export function splitByScale<T extends { spark: (number | null)[] }>(groups: UnitGroup<T>[]): UnitGroup<T>[] {
  return groups.flatMap((group) => {
    // Pico en valor absoluto; null = la serie no tiene ningún dato y se queda donde está.
    const peaks = group.items.map((item) => {
      const values = item.spark.filter((v): v is number => v != null).map(Math.abs);
      return values.length ? Math.max(...values) : null;
    });
    const top = Math.max(0, ...peaks.filter((p): p is number => p != null));
    const isSmall = (i: number) => peaks[i] != null && (peaks[i] as number) < top / SMALL_SCALE_RATIO;
    const small = group.items.filter((_, i) => isSmall(i));
    if (small.length === 0) return [group];
    return [
      { key: group.key, items: group.items.filter((_, i) => !isSmall(i)) },
      { key: `${group.key} (escala menor)`, items: small },
    ];
  });
}

// Un gráfico muestra como máximo cuatro series: hay cuatro pares de color y patrón de trazo (tokens --chart-N y
// --chart-dash-N). Un grupo con más se parte en gráficos de hasta cuatro con splitSeriesGroups.
export const MAX_SERIES_PER_CHART = 4;

// Color de cada serie, por posición dentro de su gráfico. Misma paleta en PDF y app.
export const SERIES_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

// Patrón de trazo de cada serie, por la misma posición: ninguna serie se distingue solo por el color.
export const SERIES_DASHES = ["--chart-dash-1", "--chart-dash-2", "--chart-dash-3", "--chart-dash-4"];

export function seriesColor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length];
}

// strokeDasharray de la serie. Se lee el valor del token (no "var(...)") porque Recharts lo pasa como atributo SVG.
// undefined = trazo continuo (también fuera del navegador, donde no hay tokens cargados).
export function seriesDash(index: number): string | undefined {
  const value = chartTokenValue(SERIES_DASHES[index % SERIES_DASHES.length]);
  return value && value !== "none" ? value : undefined;
}

// Parte cada grupo en gráficos de hasta MAX_SERIES_PER_CHART series, en orden. Los siguientes llevan
// "(continuación)" en la clave, como las slides de continuación del PDF.
export function splitSeriesGroups<T>(groups: UnitGroup<T>[], max = MAX_SERIES_PER_CHART): UnitGroup<T>[] {
  return groups.flatMap((group) => {
    const parts: UnitGroup<T>[] = [];
    for (let i = 0; i < group.items.length; i += max)
      parts.push({ key: i === 0 ? group.key : `${group.key} (continuación)`, items: group.items.slice(i, i + max) });
    return parts;
  });
}

// Valor de un token de gráficos, para las props de Recharts que no aceptan var() (anchos de eje, márgenes, radios de
// punto, grosor de barra). Devuelve undefined si el token no está cargado: Recharts usa entonces su valor por defecto.
export function chartTokenValue(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || undefined;
}

// El mismo valor como número (px o sin unidad). undefined si falta o no es numérico.
export function chartTokenNumber(name: string): number | undefined {
  const value = Number.parseFloat(chartTokenValue(name) ?? "");
  return Number.isFinite(value) ? value : undefined;
}
