// Armado de las secciones del PDF, compartido por la startup (ReportEditor) y el fondo (InvestorCompany).
// Solo usa tipos de reportPdf.ts: el builder (con fuentes embebidas) se importa recién al exportar.
import type { ReportPdfBlock, ReportPdfSection } from "@/lib/reportPdf";
import type { ReportSection, ValuesSnapshot } from "@/lib/financialReports";
import type { InputsMap, MetricDef, PeriodInputs } from "@/lib/metrics";
import { extractRawFieldQueries, type CalcDefLike } from "@/lib/formulaEngine";
import { parsePeriodString, prevMonth, toPeriodString, MONTH_LABELS } from "@/lib/metricPeriod";
import { buildHistoryPeriodStrs, resolveReportBlock } from "@/lib/reportBlockResolver";
import { isWithoutCurrency, type ValueCurrencies } from "@/lib/valueCurrency";
import { applicableValue, notApplicable } from "@/lib/metricApplicability";

const MONTHS_LOWER = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

type Period = { month: number; year: number };

export function pdfPeriodLabels(period: Period): { periodLabel: string; prevPeriodLabel: string } {
  return {
    periodLabel: `${MONTH_LABELS[period.month - 1]} ${period.year}`,
    prevPeriodLabel: MONTHS_LOWER[prevMonth(period.month, period.year).m - 1],
  };
}

const missingLabel = (period: Period) => `Sin dato en ${MONTHS_LOWER[period.month - 1]}.`;

const sectionHead = (section: ReportSection) => ({
  // Hay secciones sin título cargado (datos viejos): nunca mandar "undefined" al PDF.
  title: section.title || "Sección sin título",
  subtitle: section.subtitle ?? null,
  notes: section.notes ?? null,
});

// Una métrica que no está en metricById (eliminada, oculta o no compartida) no entra, igual que en pantalla.
const sectionDefs = (section: ReportSection, metricById: Record<string, MetricDef>) =>
  section.blocks.map((b) => metricById[b.metric_id]).filter((d): d is MetricDef => !!d);

/** true si alguna sección tiene al menos una métrica visible o una nota: es lo mínimo para exportar. */
export function hasPdfContent(sections: ReportSection[], metricById: Record<string, MetricDef>): boolean {
  return sections.some((s) => !!s.notes?.trim() || sectionDefs(s, metricById).length > 0);
}

/**
 * true si alguna métrica visible del reporte se calcula con campos crudos (FIELDSUM, FIELDCOUNT...), directo o a través
 * de otra métrica calculada. Si esos valores no se pudieron pedir, el PDF no puede decir "Sin dato" de ellas.
 */
export function reportUsesRawFields(sections: ReportSection[], metricById: Record<string, MetricDef>, calcDefs: CalcDefLike[]): boolean {
  const byId = new Map(calcDefs.map((d) => [d.id, d]));
  const memo = new Map<string, boolean>();
  const uses = (id: string, trail: Set<string>): boolean => {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    const def = byId.get(id);
    if (!def?.formula_expression || trail.has(id)) return false;
    const next = new Set(trail).add(id);
    const result =
      extractRawFieldQueries(def.formula_expression).length > 0 ||
      calcDefs.some((other) => other.id !== id && new RegExp(`\\b${other.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(def.formula_expression ?? "") && uses(other.id, next));
    memo.set(id, result);
    return result;
  };
  return sections.some((s) => sectionDefs(s, metricById).some((d) => uses(d.id, new Set())));
}

/** Las secciones sin métricas ni nota no van al PDF. */
export function exportablePdfSections(sections: ReportPdfSection[]): ReportPdfSection[] {
  return sections.filter((s) => s.blocks.length > 0 || !!s.notes?.trim());
}

export type LivePdfInput = {
  sections: ReportSection[];
  metricById: Record<string, MetricDef>;
  period: Period;
  currentInputs: InputsMap;
  prevInputs: InputsMap;
  historyInputs: InputsMap[];
  formulaHistory?: PeriodInputs[];
  calcDefs?: CalcDefLike[];
  rawFieldValuesByPeriod: Record<string, Record<string, number | null>>;
  evaluatedValues: Record<string, Record<string, number | null>>;
  currencies: ValueCurrencies;
};

// Valores en vivo, con el mismo resolver que la vista en pantalla.
export function buildLivePdfSections(input: LivePdfInput): ReportPdfSection[] {
  const { period } = input;
  const currentStr = toPeriodString(period.month, period.year);
  const prev = prevMonth(period.month, period.year);
  const prevStr = toPeriodString(prev.m, prev.y);
  const historyStrs = buildHistoryPeriodStrs(period);
  return input.sections.map((section) => ({
    ...sectionHead(section),
    blocks: sectionDefs(section, input.metricById).map((def): ReportPdfBlock => {
      const r = resolveReportBlock({
        def,
        currentInputs: input.currentInputs,
        prevInputs: input.prevInputs,
        historyInputs: input.historyInputs,
        formulaHistory: input.formulaHistory,
        calcDefs: input.calcDefs,
        rawFieldValues: input.rawFieldValuesByPeriod[currentStr] ?? {},
        prevRawFieldValues: input.rawFieldValuesByPeriod[prevStr] ?? {},
        evaluatedByPeriod: input.evaluatedValues[def.id],
        evaluating: false,
        currentPeriodStr: currentStr,
        prevPeriodStr: prevStr,
        historyPeriodStrs: historyStrs,
      });
      // Un monto cargado sin moneda no se imprime como "$" ni "USD".
      const unit = isWithoutCurrency(def, input.currencies, currentStr) ? "(sin moneda)" : (def.unit ?? null);
      return {
        name: def.name,
        unit,
        ...(unit === "USD" && { displayUnit: "$" }),
        current: r.current,
        change: r.change,
        spark: r.sparkData.map((p) => p.v),
        missingLabel: missingLabel(period),
        ...(r.notApplicable && { notApplicable: true }),
        ...(r.notApplicableAt && { notApplicableAt: r.notApplicableAt }),
      };
    }),
  }));
}

const isMoneyLike = (def: MetricDef) => def.value_type === "money" || (!!def.unit && /^[A-Z]{3}$/.test(def.unit));
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// Versión fija ("Como lo enviaste"): los valores salen SOLO del values_snapshot enviado. Nunca se evalúa contra datos
// vivos. Con varias monedas va una tarjeta por moneda, sin elegir ni sumar. Un faltante queda en null, nunca en 0.
export function buildSnapshotPdfSections(input: {
  sections: ReportSection[];
  metricById: Record<string, MetricDef>;
  valuesSnapshot: ValuesSnapshot | null;
  periodStr: string;
}): ReportPdfSection[] {
  const { y, m } = parsePeriodString(input.periodStr);
  const period = { month: m, year: y };
  const prev = prevMonth(m, y);
  const prevStr = toPeriodString(prev.m, prev.y);
  const historyStrs = buildHistoryPeriodStrs(period);
  const valueAt = (p: string, metricId: string, currency: string): number | null => {
    const v = input.valuesSnapshot?.[p]?.[metricId]?.[currency];
    return finite(v) ? v : null;
  };
  return input.sections.map((section) => ({
    ...sectionHead(section),
    blocks: sectionDefs(section, input.metricById).flatMap((def): ReportPdfBlock[] => {
      const currencies = Object.entries(input.valuesSnapshot?.[input.periodStr]?.[def.id] ?? {})
        .filter(([, v]) => finite(v))
        .map(([c]) => c)
        .sort((a, b) => a.localeCompare(b));
      const empty = { name: def.name, unit: def.unit ?? null, current: null, change: null, spark: historyStrs.map(() => null), missingLabel: missingLabel(period) };
      if (currencies.length === 0) return [empty];
      return currencies.map((cur) => {
        const raw = valueAt(input.periodStr, def.id, cur);
        const current = applicableValue(def, raw);
        const before = applicableValue(def, valueAt(prevStr, def.id, cur));
        const series = historyStrs.map((p) => valueAt(p, def.id, cur));
        const naAt = series.map((v) => notApplicable(def, v));
        return {
          ...empty,
          unit: cur !== "none" ? cur : isMoneyLike(def) ? "(sin moneda)" : (def.unit ?? null),
          current,
          change: current != null && before != null && before !== 0 ? ((current - before) / Math.abs(before)) * 100 : null,
          spark: series.map((v) => applicableValue(def, v)),
          ...(notApplicable(def, raw) && { notApplicable: true }),
          ...(naAt.some(Boolean) && { notApplicableAt: naAt }),
        };
      });
    }),
  }));
}
