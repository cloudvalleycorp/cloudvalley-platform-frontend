import type {
  DatasetFinding,
  Finding,
  FindingDecision,
  PercentScale,
  ScalarFinding,
  SeriesFinding,
} from "@/lib/workbookAnalysis";
import type { ManualRegion } from "@/lib/workbookIngest";

// Reglas puras para armar las decisiones del usuario. La pantalla solo las usa.

export type MetricChoices = Record<string, string | null>;

// Dos filas con la misma etiqueta pero distinto escenario (real y presupuesto)
// son filas distintas: cada una tiene su propia elección.
export function choiceKey(m: { label: string; scenario?: string | null }): string {
  return m.scenario ? `${m.scenario}::${m.label}` : m.label;
}

// Solo se arranca con la sugerencia si esa métrica puede recibir valores
// directos. Una calculada (ej. total_monto_transacciones) no se puede cargar,
// así que la fila queda sin asignar en vez de mandar un id que el backend rechaza.
export function initialSeriesChoices(f: SeriesFinding, assignable: ReadonlySet<string>): MetricChoices {
  return Object.fromEntries(
    f.metrics.map((m) => [choiceKey(m), m.suggested_metric_id && assignable.has(m.suggested_metric_id) ? m.suggested_metric_id : null])
  );
}

// Varias filas para el mismo mes: es un listado de movimientos, no una serie.
// Cargarlo como serie tomaría solo un valor por mes.
export function duplicatePeriods(f: SeriesFinding): { period: string; count: number }[] {
  const worst = new Map<string, number>();
  for (const m of f.metrics) {
    const counts = new Map<string, number>();
    for (const r of m.rows) if (r.period) counts.set(r.period, (counts.get(r.period) ?? 0) + 1);
    for (const [p, c] of counts) if (c > 1) worst.set(p, Math.max(worst.get(p) ?? 0, c));
  }
  return [...worst.entries()].map(([period, count]) => ({ period, count })).sort((a, b) => a.period.localeCompare(b.period));
}

// Rango en notación A1 (A1:D20). El backend valida el resto (solapes, hoja).
export function isValidRange(range: string): boolean {
  return /^[A-Za-z]{1,3}[1-9]\d{0,6}:[A-Za-z]{1,3}[1-9]\d{0,6}$/.test(range.trim());
}

// Pide releer esta zona como listado de filas (la salida segura del backend).
export function tableRegionFor(f: Finding): ManualRegion {
  return { sheet: f.region_ref.sheet, range: f.region_ref.range, kind: "table" };
}

// Cómo está leída hoy una zona: la que el usuario marcó a mano, o "auto".
export type ReadAs = ManualRegion["kind"] | "auto";

export function manualKindFor(regions: ManualRegion[], f: Finding): ReadAs {
  return regions.find((r) => r.sheet === f.region_ref.sheet && r.range === f.region_ref.range)?.kind ?? "auto";
}

// Cambiar cómo se lee una zona: "auto" vuelve a la lectura automática.
export function setReadAs(regions: ManualRegion[], f: Finding, kind: ReadAs): ManualRegion[] {
  const rest = regions.filter((r) => !(r.sheet === f.region_ref.sheet && r.range === f.region_ref.range));
  return kind === "auto" ? rest : [...rest, { sheet: f.region_ref.sheet, range: f.region_ref.range, kind }];
}

// Reemplaza la región manual de la misma zona y conserva las demás.
export function mergeManualRegions(current: ManualRegion[], next: ManualRegion): ManualRegion[] {
  return [...current.filter((r) => !(r.sheet === next.sheet && r.range === next.range)), next];
}

// Las zonas marcadas a mano en una hoja que ya no se analiza no se reenvían.
export function regionsForSheets(regions: ManualRegion[], include: string[] | undefined): ManualRegion[] {
  return include ? regions.filter((r) => include.includes(r.sheet)) : regions;
}

// Un número chico nunca se redondea a 0: un cero inventado sería un dato falso.
export function formatNumber(v: number | null): string {
  if (v == null) return "Sin dato";
  // Una tasa como 0,037 no puede verse igual que 0,031: bajo 1 se muestran hasta 4 decimales.
  const base = v.toLocaleString("es-AR", { maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2 });
  if (v !== 0 && Number(v.toFixed(2)) === 0 && Math.abs(v) >= 1) return v.toLocaleString("es-AR", { maximumSignificantDigits: 2 });
  return base;
}

// Una serie con meses sin año ("ene", "feb") no se puede cargar hasta decir de qué año son.
export function needsYear(f: { period_format?: string }): boolean {
  return f.period_format === "month_no_year";
}

export function parseYear(raw: string): number | null {
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 1990 && n <= 2100 ? n : null;
}

// El backend avisa con este concern cuando una zona mezcla porcentajes en escala 0 a 1 y 0 a 100.
export function hasMixedPercentScale(f: { concerns: { code: string }[] }): boolean {
  return f.concerns.some((c) => c.code === "mixed_percentage_scale");
}

// Un porcentaje exige elegir la escala (0 a 100 o 0 a 1): nunca se adivina.
export function needsPercentScale(metricIds: (string | null)[], unitOf: (id: string) => string | null): boolean {
  return metricIds.some((id) => id !== null && unitOf(id) === "%");
}

export function seriesDecision(f: SeriesFinding, choices: MetricChoices, percentScale?: PercentScale, year?: number): FindingDecision {
  return {
    finding_id: f.finding_id,
    action: "edit",
    overrides: {
      metrics: f.metrics.map((m) => ({
        label: m.label,
        metric_id: choices[choiceKey(m)] ?? null,
        ...(m.scenario ? { scenario: m.scenario } : {}),
      })),
      ...(percentScale ? { percent_scale: percentScale } : {}),
      ...(year ? { year } : {}),
    },
  };
}

// Una serie sin ninguna métrica asignada no carga nada: se avisa en la pantalla.
export function seriesAssignedCount(choices: MetricChoices): number {
  return Object.values(choices).filter((id) => id !== null).length;
}

export function scalarDecision(f: ScalarFinding, metricId: string, period: string, percentScale?: PercentScale): FindingDecision {
  return {
    finding_id: f.finding_id,
    action: "edit",
    overrides: { metric_id: metricId, period, ...(percentScale ? { percent_scale: percentScale } : {}) },
  };
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export function isValidPeriod(period: string): boolean {
  return MONTH.test(period);
}

// "Total Monto Transacciones" -> "total_monto_transacciones"
export function slugMetricId(label: string): string {
  return (
    label
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "metrica"
  );
}

// ---- Listados: el backend ya devuelve la métrica calculada por mes ----

export type DatasetProposal = DatasetFinding["suggested_aggregations"][number] & { key: string };

// Cada cálculo una sola vez (por proposal_id; si falta, por etiqueta).
export function datasetProposals(f: DatasetFinding): DatasetProposal[] {
  const seen = new Set<string>();
  const out: DatasetProposal[] = [];
  for (const a of f.suggested_aggregations) {
    const key = a.proposal_id ?? a.label;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...a, key });
  }
  return out;
}

export type DatasetChoice = { metricId: string | null; absolute: boolean };
export type DatasetPlan = {
  choices: Record<string, DatasetChoice>;
  // Métricas a las que se suman todos los cálculos asignados (mes a mes).
  combine: string[];
  // Meses que no se guardan (ej. los parciales).
  excluded: string[];
  storeRows: boolean;
  // Autoriza que un mes incompleto pise un valor ya cargado (se decide desde el resumen).
  overwritePartial: boolean;
};

// Solo arranca asignado lo que el backend recomienda y la empresa puede recibir.
export function initialDatasetPlan(f: DatasetFinding, assignable: ReadonlySet<string>): DatasetPlan {
  const choices: Record<string, DatasetChoice> = {};
  for (const p of datasetProposals(f)) {
    const rec = p.recommended;
    const usable = p.is_proposed !== false && !!rec && assignable.has(rec.metric_id);
    choices[p.key] = { metricId: usable ? rec!.metric_id : null, absolute: rec?.absolute ?? false };
  }
  return { choices, combine: [], excluded: [], storeRows: false, overwritePartial: false };
}

// Al cambiar de métrica, el signo vuelve a lo recomendado si coincide; si no, conserva el signo.
export function absoluteFor(p: DatasetProposal, metricId: string | null): boolean {
  return !!p.recommended && p.recommended.metric_id === metricId ? p.recommended.absolute : false;
}

export function assignedProposals(plan: DatasetPlan): string[] {
  return Object.entries(plan.choices).filter(([, c]) => c.metricId).map(([k]) => k);
}

function keysByMetric(plan: DatasetPlan): Map<string, string[]> {
  const byMetric = new Map<string, string[]>();
  for (const [key, c] of Object.entries(plan.choices)) if (c.metricId) byMetric.set(c.metricId, [...(byMetric.get(c.metricId) ?? []), key]);
  return byMetric;
}

// Dos cálculos a la misma métrica pisarían el mismo mes: se suman o se elige una fuente.
export function datasetConflicts(plan: DatasetPlan): { metricId: string; keys: string[] }[] {
  return [...keysByMetric(plan).entries()].filter(([id, keys]) => keys.length > 1 && !plan.combine.includes(id)).map(([metricId, keys]) => ({ metricId, keys }));
}

// Métricas que hoy reciben la suma de varios cálculos.
export function datasetSums(plan: DatasetPlan): { metricId: string; keys: string[] }[] {
  return [...keysByMetric(plan).entries()].filter(([id, keys]) => keys.length > 1 && plan.combine.includes(id)).map(([metricId, keys]) => ({ metricId, keys }));
}

export function partialPeriods(f: DatasetFinding): string[] {
  const set = new Set<string>();
  for (const p of datasetProposals(f)) for (const m of p.monthly ?? []) if (m.partial) set.add(m.period);
  return [...set].sort();
}

const hasNegative = (p: DatasetProposal) => p.has_negative_values === true;

// Con montos negativos y una métrica asignada, el signo es una decisión: se confirma a la vista y se manda explícito.
export function datasetNeedsSign(f: DatasetFinding, plan: DatasetPlan): boolean {
  return datasetProposals(f).some((p) => hasNegative(p) && !!plan.choices[p.key]?.metricId);
}

// Siempre se manda el signo explícito: el backend nunca guarda en silencio.
export function datasetDecision(f: DatasetFinding, plan: DatasetPlan, extra?: { overwritePartial?: boolean }): FindingDecision {
  const byKey = new Map(datasetProposals(f).map((p) => [p.key, p]));
  const summed = new Set(datasetSums(plan).map((s) => s.metricId));
  const monthly = Object.entries(plan.choices).flatMap(([key, c]) => {
    const p = byKey.get(key);
    if (!p || !c.metricId) return [];
    return [
      {
        ...(p.proposal_id ? { proposal_id: p.proposal_id } : {}),
        label: p.label,
        metric_id: c.metricId,
        absolute: hasNegative(p) ? c.absolute : false,
        // El backend exige "sum" en TODAS las entradas de la misma métrica.
        ...(summed.has(c.metricId) ? { combine: "sum" as const } : {}),
      },
    ];
  });
  return {
    finding_id: f.finding_id,
    action: "edit",
    overrides: {
      monthly_metrics: monthly,
      ...(plan.excluded.length > 0 ? { exclude_periods: [...plan.excluded].sort() } : {}),
      ...(extra?.overwritePartial || plan.overwritePartial ? { overwrite_partial: true } : {}),
      ...(plan.storeRows ? { store_rows: true } : {}),
    },
  };
}

// Lo mismo que aceptar el listado, pero explícito: sirve para sumarle opciones (parciales).
export function recommendedDatasetDecision(f: DatasetFinding, assignable: ReadonlySet<string>, extra?: { overwritePartial?: boolean; excluded?: string[] }): FindingDecision {
  const plan = initialDatasetPlan(f, assignable);
  return datasetDecision(f, { ...plan, excluded: extra?.excluded ?? [] }, { overwritePartial: extra?.overwritePartial });
}

// Resuelve los meses parciales que pisarían un valor cargado: conservar lo anterior
// (se excluyen esos meses) o reemplazar (se autoriza). Devuelve las decisiones nuevas.
export function resolvePartialDecisions(
  findings: Finding[],
  answers: ReadonlyMap<string, FindingDecision>,
  partials: { finding_id: string; period: string }[],
  mode: "keep" | "replace",
  assignable: ReadonlySet<string>
): FindingDecision[] {
  const ids = [...new Set(partials.map((p) => p.finding_id))];
  return ids.flatMap((id): FindingDecision[] => {
    const f = findings.find((x) => x.finding_id === id);
    if (!f || f.kind !== "dataset") return [];
    const current = answers.get(id) ?? recommendedDatasetDecision(f, assignable);
    if (current.action !== "edit" || !current.overrides || !("monthly_metrics" in current.overrides)) return [];
    const o = current.overrides;
    if (mode === "replace") return [{ ...current, overrides: { ...o, overwrite_partial: true } }];
    const periods = new Set([...(o.exclude_periods ?? []), ...partials.filter((p) => p.finding_id === id).map((p) => p.period)]);
    return [{ ...current, overrides: { ...o, exclude_periods: [...periods].sort() } }];
  });
}

export function skipDecision(f: Finding): FindingDecision {
  return { finding_id: f.finding_id, action: "skip" };
}

export function acceptDecision(f: Finding): FindingDecision {
  return { finding_id: f.finding_id, action: "accept" };
}

export type Progress = { total: number; pending: number; resolved: number };

export function reviewProgress(findings: Finding[], answered: ReadonlySet<string>): Progress {
  const needing = findings.filter((f) => f.needs_confirmation);
  const pending = needing.filter((f) => !answered.has(f.finding_id)).length;
  return { total: findings.length, pending, resolved: needing.length - pending };
}

// "2026-07" -> "jul 2026". Lo que no es un mes válido se muestra tal cual.
export function periodLabel(p: string): string {
  if (!isValidPeriod(p)) return p;
  const [y, m] = p.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("es-AR", { month: "short", year: "numeric" }).replace(".", "");
}

export function periodRangeLabel(first: string | null, last: string | null): string {
  if (!first || !last) return "sin períodos";
  return first === last ? periodLabel(first) : `${periodLabel(first)} a ${periodLabel(last)}`;
}

// Un hallazgo "listo" que igual exige respuesta con lo que se propone cargar:
// un porcentaje sin escala, o una serie con varias filas por mes. Solo cuentan
// las métricas que reciben valores directos, así nunca queda trabado sin salida.
export function readyNeedsDecision(f: Finding, assignable: ReadonlySet<string>, unitOf: (id: string) => string | null): boolean {
  if (f.kind === "series") {
    const choices = initialSeriesChoices(f, assignable);
    const aiSuggested = f.metrics.some((m) => m.match_basis === "ai" && !!m.suggested_metric_id && assignable.has(m.suggested_metric_id));
    return aiSuggested || needsPercentScale(Object.values(choices), unitOf) || (seriesAssignedCount(choices) > 0 && duplicatePeriods(f).length > 0);
  }
  if (f.kind === "dataset") {
    // Un conflicto de dos cálculos a la misma métrica, o un signo por decidir, no pueden pasar sin respuesta.
    const plan = initialDatasetPlan(f, assignable);
    return datasetConflicts(plan).length > 0 || datasetNeedsSign(f, plan);
  }
  if (f.kind === "scalar") return !!f.suggested_metric_id && assignable.has(f.suggested_metric_id) && needsPercentScale([f.suggested_metric_id], unitOf);
  return false;
}
