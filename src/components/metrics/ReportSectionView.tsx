import { useMemo, type ReactNode } from "react";
import { type MetricDef, type InputsMap, type PeriodInputs } from "@/lib/metrics";
import { type CalcDefLike } from "@/lib/formulaEngine";
import type { ReportSection } from "@/lib/financialReports";
import type { NumberFormat } from "@/lib/companySettings";
import { periodRange, prevMonth, toPeriodString } from "@/lib/metricPeriod";
import { buildHistoryPeriodStrs, isQueryBasedMetric, resolveReportBlock } from "@/lib/reportBlockResolver";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";
import { MetricValueCard } from "@/components/metrics/MetricValueCard";
import type { MoneyStyle } from "@/lib/reportCardValue";
import { isWithoutCurrency, type ValueCurrencies } from "@/lib/valueCurrency";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonGroup } from "@/components/ds";

type Props = {
  section: ReportSection;
  metricById: Record<string, MetricDef>;
  currentInputs: InputsMap;
  prevInputs: InputsMap;
  historyInputs: InputsMap[];
  formulaHistory?: PeriodInputs[];
  // All of the company's calculated metrics (not just this report's blocks)
  // so a formula can reference one that isn't itself in the report.
  calcDefs?: CalcDefLike[];
  // Valores pre-resueltos de FIELDSUM/etc. para el período actual y el
  // anterior — ver useRawFieldValues. El sparkline no los usa (misma
  // limitación conocida que CalculatedMetricsGrid).
  rawFieldValues?: Record<string, number | null>;
  prevRawFieldValues?: Record<string, number | null>;
  // Necesarios para pedir los valores de las métricas query-based del
  // bloque vía evaluate-metrics (ver useEvaluatedMetrics) — las legacy
  // (formula_expression) no lo necesitan.
  companyId: string | null;
  period: { month: number; year: number };
  onInfo: (m: MetricDef) => void;
  // Formato de numeración que se aplica a los valores (la vista del fondo lo recibe del servidor); sin él, el de siempre.
  numberFormat?: NumberFormat | null;
  // true mientras la startup carga su propio formato. La vista del fondo no lo pasa: su formato llega con los datos.
  numberFormatLoading?: boolean;
  // Moneda de cada valor cargado (período -> clave -> moneda). Con ella, un monto sin moneda se dice "(sin moneda)".
  currencies?: ValueCurrencies;
  // Vacíos (ADR-0024). Sin estas props valen los textos neutros, que también lee el fondo: sin botón.
  emptyDescription?: string;
  emptyAction?: { label: string; onClick: () => void };
  // Reemplaza el mensaje de una métrica sin valor, para ofrecer la acción según quién mira.
  missingMessageFor?: (def: MetricDef) => ReactNode;
  // Muestra la nota de la sección bajo sus tarjetas. La vista del fondo la pide: es el mismo texto que sale en el PDF
  // (ADR-0056). El editor de la startup no, porque ya la edita en su propio campo.
  showNote?: boolean;
  // Solo la ficha del fondo: dólar con su código ("USD 1.234.567") y contra qué mes se compara ("vs. octubre").
  // Sin ellas, el editor de la startup queda igual: "$1.234.567" y "vs. mes anterior".
  moneyStyle?: MoneyStyle;
  changeLabel?: string | null;
};

// A report block can be an input or a calculated metric — unlike Growth
// Tracker (which splits them into a list + a grid), a report renders blocks
// as one grid in the exact order the owner arranged them, so both types
// share this one card shape.
export function ReportSectionView({
  section,
  metricById,
  currentInputs,
  prevInputs,
  historyInputs,
  formulaHistory,
  calcDefs,
  rawFieldValues,
  prevRawFieldValues,
  companyId,
  period,
  onInfo,
  numberFormat,
  numberFormatLoading,
  currencies = {},
  emptyDescription = "Aquí verás las métricas que la startup incluya, con su valor del período. Si suma alguna en una versión nueva, aparecerá aquí.",
  emptyAction,
  missingMessageFor,
  showNote = false,
  moneyStyle,
  changeLabel,
}: Props) {
  const resolvedBlocks = section.blocks.map((b) => metricById[b.metric_id]).filter((d): d is MetricDef => !!d);

  const currentPeriodStr = toPeriodString(period.month, period.year);
  const prevPeriod = prevMonth(period.month, period.year);
  const prevPeriodStr = toPeriodString(prevPeriod.m, prevPeriod.y);
  const historyPeriodStrs = useMemo(() => buildHistoryPeriodStrs(period), [period.month, period.year]);
  const evalRange = periodRange(period, 5);

  const queryMetricIds = useMemo(
    () => resolvedBlocks.filter((d) => d.metric_type === "calculated" && d.query && !d.formula_expression).map((d) => d.id),
    [resolvedBlocks]
  );
  const { values: evaluatedValues, loading: evaluating } = useEvaluatedMetrics(
    companyId,
    queryMetricIds,
    queryMetricIds.length > 0 ? { period_from: evalRange.from, period_to: evalRange.to } : null
  );

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-md font-medium text-text">{section.title}</h2>
        {section.subtitle && <p className="text-xs text-text-secondary">{section.subtitle}</p>}
      </div>
      {resolvedBlocks.length === 0 ? (
        <EmptyState title="Esta sección todavía no tiene métricas." description={emptyDescription} action={emptyAction} bordered={false} className="p-8" />
      ) : (
        <>
        {/* Un solo anuncio por grilla mientras carga el formato (ADR-0069); las tarjetas no anuncian. */}
        {numberFormatLoading && (
          <SkeletonGroup label="Cargando los valores de las métricas" className="sr-only">
            {null}
          </SkeletonGroup>
        )}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {resolvedBlocks.map((def) => (
            <MetricBlockCard
              key={def.id}
              def={def}
              currentInputs={currentInputs}
              prevInputs={prevInputs}
              historyInputs={historyInputs}
              formulaHistory={formulaHistory}
              calcDefs={calcDefs}
              rawFieldValues={rawFieldValues}
              prevRawFieldValues={prevRawFieldValues}
              evaluatedByPeriod={evaluatedValues[def.id]}
              evaluating={evaluating}
              currentPeriodStr={currentPeriodStr}
              prevPeriodStr={prevPeriodStr}
              historyPeriodStrs={historyPeriodStrs}
              onInfo={onInfo}
              numberFormat={numberFormat}
              numberFormatLoading={numberFormatLoading}
              withoutCurrency={isWithoutCurrency(def, currencies, currentPeriodStr)}
              missingNote={missingMessageFor?.(def)}
              moneyStyle={moneyStyle}
              changeLabel={changeLabel}
            />
          ))}
        </div>
        </>
      )}
      {showNote && section.notes?.trim() && <p className="text-base text-text whitespace-pre-line">{section.notes.trim()}</p>}
    </div>
  );
}

function MetricBlockCard({
  def,
  currentInputs,
  prevInputs,
  historyInputs,
  formulaHistory,
  calcDefs = [],
  rawFieldValues = {},
  prevRawFieldValues = {},
  evaluatedByPeriod,
  evaluating,
  currentPeriodStr,
  prevPeriodStr,
  historyPeriodStrs,
  onInfo,
  numberFormat,
  numberFormatLoading,
  withoutCurrency = false,
  missingNote,
  moneyStyle,
  changeLabel,
}: {
  def: MetricDef;
  moneyStyle?: MoneyStyle;
  changeLabel?: string | null;
  withoutCurrency?: boolean;
  missingNote?: ReactNode;
  currentInputs: InputsMap;
  prevInputs: InputsMap;
  historyInputs: InputsMap[];
  formulaHistory?: PeriodInputs[];
  calcDefs?: CalcDefLike[];
  rawFieldValues?: Record<string, number | null>;
  prevRawFieldValues?: Record<string, number | null>;
  evaluatedByPeriod?: Record<string, number | null>;
  evaluating: boolean;
  currentPeriodStr: string;
  prevPeriodStr: string;
  historyPeriodStrs: string[];
  onInfo: (m: MetricDef) => void;
  numberFormat?: NumberFormat | null;
  numberFormatLoading?: boolean;
}) {
  const isQueryBased = isQueryBasedMetric(def);

  const resolved = useMemo(
    () =>
      resolveReportBlock({
        def,
        currentInputs,
        prevInputs,
        historyInputs,
        formulaHistory,
        calcDefs,
        rawFieldValues,
        prevRawFieldValues,
        evaluatedByPeriod,
        evaluating,
        currentPeriodStr,
        prevPeriodStr,
        historyPeriodStrs,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
    def,
    currentInputs,
    prevInputs,
    historyInputs,
    formulaHistory,
    calcDefs,
    rawFieldValues,
    prevRawFieldValues,
    isQueryBased,
    evaluatedByPeriod,
    evaluating,
    currentPeriodStr,
    prevPeriodStr,
    historyPeriodStrs,
  ]);

  return (
    <MetricValueCard
      name={def.name}
      unit={def.unit}
      onInfo={() => onInfo(def)}
      current={resolved.current}
      notApplicable={resolved.notApplicable}
      missing={resolved.missing}
      missingMessage={
        resolved.missing.includes("__query_evaluating__")
          ? "Calculando…"
          : resolved.missing.includes("__query_no_data__")
            ? (missingNote ?? "Sin datos suficientes para este período. El valor aparecerá cuando estén cargados.")
            : (missingNote ?? "Sin dato en este período. El valor aparecerá cuando la startup cargue lo que falta.")
      }
      error={resolved.error}
      change={resolved.change}
      sparkData={resolved.sparkData}
      numberFormat={numberFormat}
      numberFormatLoading={numberFormatLoading}
      withoutCurrency={withoutCurrency}
      moneyStyle={moneyStyle}
      changeLabel={changeLabel}
    />
  );
}
