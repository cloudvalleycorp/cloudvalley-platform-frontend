import { chartTokenNumber } from "@/lib/reportChartGroups";
import { formatRequirementValue, type MetricRequirement } from "@/lib/metricRequirements";

export type PortfolioBarRow = { name: string; value: number | null; status: string };

// S-D4: una celda oculta por la startup ("hidden") nunca usa su valor: sin barra y rotulada "No visible".
// Un faltante tampoco dibuja barra (displayValue null, nunca 0): el rótulo dice "Sin dato" (ADR-0052).
export function portfolioBarData(rows: PortfolioBarRow[], requirement: MetricRequirement) {
  return rows
    .map((r) => (r.status === "hidden" ? { ...r, value: null } : r))
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))
    .map((r) => ({
      name: r.name,
      value: r.value,
      displayValue: r.value,
      label: r.status === "hidden" ? "No visible" : r.value === null ? "Sin dato" : formatRequirementValue(r.value, requirement),
    }));
}

// Ancho del eje de nombres: el del nombre más largo medido con la tipografía del eje, con tope en --chart-category-w.
// Así en un teléfono no queda un hueco a la izquierda cuando los nombres son cortos, y un nombre largo sigue usando el
// ancho completo del token. Sin canvas (pruebas, SSR) o sin medida válida se usa el tope.
export function categoryAxisWidth(names: string[]): number | undefined {
  const cap = chartTokenNumber("--chart-category-w");
  if (cap === undefined || typeof document === "undefined") return cap;
  const ctx = document.createElement("canvas").getContext?.("2d");
  const size = chartTokenNumber("--text-xs");
  if (!ctx || !size) return cap;
  ctx.font = `${size}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif"}`;
  const longest = Math.max(0, ...names.map((n) => ctx.measureText(n).width));
  if (!Number.isFinite(longest) || longest <= 0) return cap;
  const width = Math.ceil(longest) + (chartTokenNumber("--space-2") ?? 0);
  return Math.min(cap, width);
}

// Props del texto del eje de nombres. Recharts mide el texto para decidir dónde partirlo con `style` (no con el atributo
// font-size): sin tamaño y fuente en `style` mide con 16 px y parte en dos líneas un nombre que cabe en el ancho del eje,
// lo que dejaba un hueco a la izquierda (más de 50 px a 390 px). Con `style` mide con la tipografía real del eje.
export function categoryTickProps() {
  const size = chartTokenNumber("--text-xs");
  return {
    fontSize: size,
    style: { fontSize: size === undefined ? undefined : `${size}px`, fontFamily: "var(--font-sans)" },
    fill: "var(--chart-axis-text)",
  };
}
