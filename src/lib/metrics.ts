// CAPA: Metrics Registry / Domain del Growth Tracker — el modelo de una
// métrica (tipos, formatters) independiente de dónde se guarda. El catálogo
// real vive en backend (list-metrics/upsert-metric-definition, ver
// lib/financialData.ts); esto es la forma en que el frontend lo entiende.
import type { FinancialMetricDef } from "@/lib/financialData";
import { isQuerySpec, type QuerySpec } from "@/lib/querySpec";

export type MetricType = "input" | "calculated";
// "text" cubre el caso borde de una métrica que muestra directamente un
// campo crudo de texto (no el uso principal — los campos crudos viven en
// las conexiones, no en el catálogo de métricas, ver RawField más abajo).
export type ValueType = "money" | "count" | "percentage" | "text";

export type MetricDef = {
  id: string;
  name: string;
  category: string;
  metric_type: MetricType;
  input_key: string | null;
  value_type: ValueType | null;
  // Opcional: list-metrics lo suma a las métricas propias (aditivo). Si el
  // backend aún no lo manda, llega undefined y no se usa para excluir.
  periodicity?: "monthly" | "quarterly" | "annual" | null;
  // Which source currently feeds this input metric — null/"manual_form" means
  // it's typed in by hand; anything else ("sheet", "stripe", ...) means an
  // integration owns it now and InputsPanel/AnnualGrid show it read-only.
  // Always null for metric_type "calculated" (not applicable).
  // NOTE: desde el rediseño a datos crudos + FIELDSUM-style fórmulas, una
  // integración ya no llena un input_key directamente — llena un RawField
  // (ver más abajo), consumido desde una fórmula de una métrica calculada.
  // Backend confirma que source/source_connection_id vienen siempre null
  // ahora — el bloqueo de carga manual en InputsPanel/AnnualGrid queda
  // dormido para datos de integraciones (las métricas calculadas nunca
  // tuvieron carga manual de por sí), no se retira el código porque sigue
  // siendo correcto (source null = editable), solo deja de activarse acá.
  source: string | null;
  // Qué conexión (de posiblemente varias) es responsable — solo se usaba
  // cuando source !== null. Ver nota arriba.
  source_connection_id: string | null;
  // Legacy (texto libre) — ver query abajo. Coexisten: una métrica sin
  // editar con el query builder todavía tiene esto, no query.
  formula_expression: string | null;
  // Árbol estructurado que reemplaza a formula_expression para métricas
  // calculadas nuevas — ver src/lib/querySpec.ts. null en métricas viejas
  // sin editar o en métricas de tipo "input".
  query: QuerySpec | null;
  unit: string | null;
  formula: string | null;
  description: string | null;
  why_it_matters: string | null;
  benchmark: string | null;
  order_index: number;
  // Contrato ampliado 2026-08-23 (rediseño Investor): distingue métrica
  // "estándar" (comparable entre empresas) de "custom" (KPI propio) —
  // separa las pestañas Performance/KPIs del Company Workspace. Default
  // "custom" cuando el backend no lo manda.
  metric_class: "standard" | "custom";
  standard_key: string | null;
  // Contrato ampliado 2026-08-30 (Metrics AI-native) — ver financialData.ts.
  currency: string | null;
  source_role: "primary" | "secondary" | "derived" | "reporting" | null;
};

const SOURCE_LABELS: Record<string, string> = {
  sheet: "Google Sheets",
  stripe: "Stripe",
};

/** Human label for an automated source, or null when the field is manual (nothing to show). */
export function sourceLabel(source: string | null): string | null {
  if (!source || source === "manual_form") return null;
  return SOURCE_LABELS[source] ?? source;
}

const SOURCE_SETTINGS_PATHS: Record<string, string> = {
  sheet: "/growth-tracker/sheets",
};

/**
 * Where to send the user to fix a value that comes from an automated source
 * — null if that integration has no settings screen yet. For "sheet", a
 * company can have several connections at once, so connectionId (when
 * known) links straight to the one responsible instead of a generic list
 * the user has to search through.
 */
export function sourceSettingsPath(source: string | null, connectionId?: string | null): string | null {
  if (!source) return null;
  const base = SOURCE_SETTINGS_PATHS[source];
  if (!base) return null;
  return connectionId ? `${base}?connection_id=${encodeURIComponent(connectionId)}` : base;
}

// Un campo crudo traído por una integración (Sheets, a futuro Stripe) — vive
// en el namespace de la conexión, NO es una métrica ni aparece en el
// catálogo de Métricas. Solo se usa como argumento de FIELDSUM/FIELDCOUNT/
// FIELDCOUNTD/FIELDAVG dentro de una fórmula (ver formulaEngine.ts). Viene
// de GET /list-raw-fields.
export type RawField = {
  field_key: string;
  value_type: "number" | "text";
  connection_id: string;
  sample_column: string;
  // Generada por IA a partir de una muestra de la columna, o editada a mano
  // por el founder al guardar el mapeo (ver save-sheet-mapping) — null en
  // mapeos guardados antes de este campo (2026-08-11) hasta que se
  // vuelvan a guardar. Mostrar sin tooltip cuando es null, no como error.
  description: string | null;
  // "Nombre de planilla · nombre de hoja" de la conexión dueña de este
  // campo — lo arma el caller (list-raw-fields no lo manda) cruzando con
  // list-sheet-connections. Dos conexiones distintas pueden mapear una
  // columna con el mismo nombre visible ("Monto") a field_keys iguales o
  // parecidos — sin esto, el query builder no tiene cómo distinguirlas.
  // null mientras las conexiones todavía no cargaron.
  connection_label: string | null;
};

export type InputsMap = Record<string, number>; // input_key -> value

// One period's worth of raw inputs, tagged with when it is — needed by
// SUMLAST/AVGLAST/YTD (src/lib/formulaEngine.ts) to know how far back "last
// N months" or "this year" reaches. Chronological, oldest first; the last
// entry should be the "current" period being evaluated.
export type PeriodInputs = { month: number; year: number; values: InputsMap };

// Shared formatter for a raw input value given its value_type (money/count/
// percentage) — used everywhere a "campo" is entered or listed as a formula
// suggestion, so $ / % / plain-number formatting stays consistent.
export function formatValueByType(value: number | undefined | null, valueType: ValueType | null | undefined): string {
  if (value === undefined || value === null) return "Sin dato";
  if (valueType === "money") return `$${value.toLocaleString()}`;
  if (valueType === "percentage") return `${value.toLocaleString()}%`;
  return value.toLocaleString();
}

// Maps the GCP financial module's metric shape onto the frontend's MetricDef
// — used by every hook/page that reads GET /list-metrics.
export function toMetricDef(d: FinancialMetricDef): MetricDef {
  return {
    id: d.metric_id,
    name: d.name,
    category: d.category,
    metric_type: d.metric_type,
    input_key: d.input_key,
    value_type: d.value_type ?? null,
    source: d.source ?? null,
    source_connection_id: d.source_connection_id ?? null,
    formula_expression: d.formula_expression,
    query: isQuerySpec(d.query) ? d.query : null,
    unit: d.unit,
    formula: d.formula_expression,
    description: d.description ?? null,
    why_it_matters: d.why_it_matters ?? null,
    benchmark: d.benchmark ?? null,
    order_index: d.display_order,
    metric_class: d.metric_class ?? "custom",
    standard_key: d.standard_key ?? null,
    currency: d.currency ?? null,
    source_role: d.source_role ?? null,
    periodicity: d.periodicity ?? null,
  };
}

// Percent change between two metric values, null when either side is
// missing or the comparison is meaningless (division by zero).
export function percentChange(current: number | null, prev: number | null): number | null {
  if (current == null || prev == null || prev === 0) return null;
  return ((current - prev) / Math.abs(prev)) * 100;
}

export type LatestReading = {
  period: string | null;
  current: number | null;
  prev: number | null;
  // El último período del rango no tiene dato pero uno anterior sí.
  stale: boolean;
};

// El backend devuelve null para períodos sin dato (a veces el mes en curso aún
// no se sincronizó). La lectura vigente es el último período con valor, nunca
// un cero inventado ni "sin dato" si un mes anterior sí lo tiene.
export function latestReading(series: Record<string, number | null | undefined>): LatestReading {
  const periods = Object.keys(series).sort();
  const withData = periods.filter((p) => typeof series[p] === "number" && Number.isFinite(series[p] as number));
  if (withData.length === 0) return { period: null, current: null, prev: null, stale: false };
  const last = withData[withData.length - 1];
  const prevPeriod = withData.length > 1 ? withData[withData.length - 2] : null;
  return {
    period: last,
    current: series[last] as number,
    prev: prevPeriod ? (series[prevPeriod] as number) : null,
    stale: last !== periods[periods.length - 1],
  };
}

// "2026-09" -> "septiembre"
export function periodMonthName(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("es-AR", { month: "long" });
}

// Miles/millones/miles de millones/billones, en ese orden de magnitud —
// antes se cortaba en "M" (millones), así que 12.345.678.910 se mostraba
// "$12345.7M" en vez de "$12.3B". `i > 0` en el chequeo de borde evita
// mostrar "1000.0M" cuando el redondeo a 1 decimal cruza al tier de arriba
// (ej. 999.999.999.999 → "1000.0B" en vez de "1.0T").
const SCALE_TIERS = [
  { divisor: 1_000_000_000_000, suffix: "T" },
  { divisor: 1_000_000_000, suffix: "B" },
  { divisor: 1_000_000, suffix: "M" },
  { divisor: 1_000, suffix: "k" },
] as const;

function abbreviateScale(value: number): string {
  for (let i = 0; i < SCALE_TIERS.length; i++) {
    const { divisor, suffix } = SCALE_TIERS[i];
    if (Math.abs(value) < divisor) continue;
    const scaled = value / divisor;
    if (Math.abs(scaled) >= 999.95 && i > 0) {
      const up = SCALE_TIERS[i - 1];
      return `${(value / up.divisor).toFixed(1)}${up.suffix}`;
    }
    return `${scaled.toFixed(1)}${suffix}`;
  }
  return value.toFixed(0);
}

export function formatMetricValue(value: number | null, unit: string | null, withoutCurrency = false): string {
  if (value === null || value === undefined) return "Sin dato";
  const abs = Math.abs(value);
  if (unit === "USD" && withoutCurrency) {
    return `${abs >= 1_000 ? abbreviateScale(value) : value.toFixed(0)} (sin moneda)`;
  }
  if (unit === "USD") {
    if (abs >= 1_000) return `$${abbreviateScale(value)}`;
    return `$${value.toFixed(0)}`;
  }
  if (unit === "%") return `${value.toFixed(1)}%`;
  if (unit === "x") return `${value.toFixed(2)}x`;
  if (unit === "meses") return `${value.toFixed(1)} meses`;
  if (abs >= 1_000) return abbreviateScale(value);
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
