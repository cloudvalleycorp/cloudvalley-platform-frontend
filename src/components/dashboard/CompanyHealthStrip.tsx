import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { Button, Card, CardMessage, StatTile, type StatDelta } from "@/components/ds";
import { KpiPickerDialog } from "@/components/metrics/KpiPickerDialog";
import { periodMonthName, type MetricDef } from "@/lib/metrics";
import { defaultDashboardKpiIds, kpiCurrencyNote, kpiGridClass, kpiTileReading, type KpiSaveOutcome } from "@/lib/dashboardKpis";
import { compareWithPrevious, lastCompletePeriod, periodName, variationDelta } from "@/lib/variation";
import { formatMetricUnit } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";
import { MetricInfoSheet } from "@/components/metrics/MetricInfoSheet";
import { applicableValue, NOT_APPLICABLE_LABEL, NOT_APPLICABLE_SHORT, notApplicable } from "@/lib/metricApplicability";

type Props = {
  metrics: MetricDef[];
  selectedIds: string[];
  values: Record<string, Record<string, number | null | undefined>>;
  loading: boolean;
  monthLabel: string;
  saving: boolean;
  onChangeSelected: (ids: string[]) => Promise<KpiSaveOutcome>;
  /** Falló el cálculo de las métricas calculadas: no es "sin dato". */
  error?: boolean;
  /** Falló la lectura de lo cargado (métricas de carga): no es "sin dato". */
  inputsError?: boolean;
  /** Moneda de cada valor cargado y meses con varias monedas (de list-records). */
  currencies?: Record<string, Record<string, string | null>>;
  valuesByCurrency?: Record<string, Record<string, Record<string, number>>>;
  onRetry?: () => void;
  /** Texto de por qué no se puede cargar ni elegir (plan en solo lectura). null o ausente: se puede. */
  writeBlocked?: string | null;
  /** Formato de numeración de la startup; null = sin configurar, se lee como es. */
  numberFormat: NumberFormat | null;
  /** Falló la lectura de la lista guardada de KPIs: no se muestra el default ni se deja elegir. */
  kpisError?: boolean;
  /** La lista viene guardada por la startup (true) o es la sugerida porque nunca se configuró (false). */
  isSaved?: boolean;
  onRetryKpis?: () => void;
  /** Mostrar aquí la explicación de solo lectura. false cuando otra parte de la pantalla (la guía) ya la muestra. */
  showWriteBlockedNote?: boolean;
};

function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// El mes de referencia es el último mes cerrado, igual que Métricas (lastCompletePeriod). Usa la hora del
// navegador y la startup tiene huso propio: ese desfase (FND-12) no se resuelve aquí.
// Regla por tarjeta (nunca dos cifras): valor del mes de referencia con su delta; sin él, el más reciente de toda
// la serie con su mes (con delta solo si ese mes ya cerró); sin ninguno, cargar o "sin dato" del mes de referencia.
// Delta siempre neutro (skill cloudvalley-brand): flecha y texto, sin color según el signo.
function KpiTile({
  metric,
  series,
  monthLabel,
  canLoad,
  numberFormat,
  onDetail,
  currencies,
  valuesByCurrency,
}: {
  metric: MetricDef;
  series: Record<string, number | null | undefined>;
  monthLabel: string;
  canLoad: boolean;
  numberFormat: NumberFormat | null;
  onDetail: () => void;
  currencies: Record<string, Record<string, string | null>>;
  valuesByCurrency: Record<string, Record<string, Record<string, number>>>;
}) {
  const navigate = useNavigate();
  const reference = lastCompletePeriod();
  const today = currentPeriod();
  const currentYear = new Date().getFullYear();
  const reading = kpiTileReading(series, reference, today);
  const note = kpiCurrencyNote(metric, reading.kind === "none" ? null : reading.period, reference, currencies, valuesByCurrency);
  if (note?.kind === "multi") {
    // Varias monedas en un mes más reciente: no se elige una ni se suman.
    return (
      <StatTile
        label={metric.name}
        value="Varias"
        context={`Monedas distintas en ${periodMonthName(note.period)}`}
        onOpen={() => navigate(`/metrics?tab=explorer&period=${note.period}`)}
      />
    );
  }
  if (reading.kind === "none" && !canLoad) return <StatTile label={metric.name} value={null} context={`Sin dato en ${monthLabel}`} />;
  if (reading.kind === "none") {
    // Sin dato la tarjeta entera lleva a cargar el mes de referencia.
    return (
      <StatTile
        label={metric.name}
        value={null}
        context={`Cargar el dato de ${monthLabel}`}
        onOpen={() => navigate(`/metrics?tab=explorer&period=${reference}&load=${encodeURIComponent(metric.id)}`)}
      />
    );
  }
  if (notApplicable(metric, reading.value)) return <StatTile label={metric.name} value={null} emptyLabel={NOT_APPLICABLE_LABEL} context={NOT_APPLICABLE_SHORT} onOpen={onDetail} />;
  const comparable = Object.fromEntries(Object.entries(series).map(([p, v]) => [p, applicableValue(metric, v)]));
  // Con otra moneda o sin moneda el cambio contra el mes anterior no es comparable. El mes en curso no lleva delta: no cerró.
  let delta: StatDelta | undefined;
  if (!(reading.kind === "latest" && reading.current)) {
    const comparison = !note ? compareWithPrevious(comparable, reading.period) : { change: null, label: null };
    delta = variationDelta(comparison.change, comparison.label, numberFormat);
  }
  const context =
    reading.kind === "latest"
      ? reading.current
        ? `Dato de ${periodName(reading.period, currentYear)}, mes en curso`
        : `Dato de ${periodName(reading.period, currentYear)}`
      : undefined;
  return (
    <StatTile
      label={metric.name}
      value={
        note?.kind === "other"
          ? `${note.code} ${formatMetricUnit(reading.value, null, numberFormat, true)}`
          : formatMetricUnit(reading.value, metric.unit, numberFormat, true, note?.kind === "none")
      }
      delta={delta}
      context={context}
      onOpen={onDetail}
    />
  );
}

export function CompanyHealthStrip({ metrics, selectedIds, values, loading, monthLabel, saving, onChangeSelected, error = false, inputsError = false, currencies = {}, valuesByCurrency = {}, onRetry, writeBlocked = null, numberFormat, kpisError = false, isSaved = true, onRetryKpis, showWriteBlockedNote = true }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  // El mensaje de error se desmonta al reintentar: el foco pasa al título para no caer en <body>.
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Ficha de la métrica: definición e historial (también explica una tarjeta que no aplica).
  const [detail, setDetail] = useState<MetricDef | null>(null);
  const byId = useMemo(() => new Map(metrics.map((m) => [m.id, m])), [metrics]);
  const tiles = selectedIds.map((id) => byId.get(id)).filter((m): m is MetricDef => m !== undefined);
  const defaultIds = useMemo(() => defaultDashboardKpiIds(metrics), [metrics]);
  // Cada tarjeta falla por su propia fuente: las de carga leen registros, las calculadas leen evaluate-metrics.
  const tileFailed = (m: MetricDef) => (m.metric_type === "input" ? inputsError : error);
  const anyFailed = !loading && tiles.some(tileFailed);
  // "Datos de <mes>" se dice una vez y solo si alguna tarjeta muestra el mes de referencia o lo pide ("Cargar"/"Sin dato").
  const referencePeriod = lastCompletePeriod();
  const showMonthPhrase =
    !loading && !kpisError && tiles.some((m) => !tileFailed(m) && kpiTileReading(values[m.id] ?? {}, referencePeriod, currentPeriod()).kind !== "latest");

  // Sin tarjetas hay dos casos: sin lista guardada y sin métricas estándar, o lista guardada cuyas métricas ya no están.
  const emptyCard = !loading && !kpisError && tiles.length === 0;
  const showSuggestedNote = !isSaved && tiles.length > 0 && !loading && !writeBlocked && !kpisError;
  // Una sola línea auxiliar bajo el título: el rótulo de la lista sugerida o, en solo lectura, su explicación (excluyentes).
  const showWriteNote = !!writeBlocked && showWriteBlockedNote && !emptyCard;

  return (
    <section aria-labelledby="kpis-titulo" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="kpis-titulo" ref={headingRef} tabIndex={-1} className="text-md focus-visible:outline-none font-medium text-text-secondary">
            KPIs principales
          </h2>
          {showMonthPhrase && <span className="text-sm text-text-secondary">Datos de {monthLabel}</span>}
        </div>
        {!emptyCard && (
          <Button size="sm" {...(writeBlocked ? { "aria-disabled": true, title: writeBlocked } : {})} disabled={kpisError || loading || !!writeBlocked} onClick={() => setPickerOpen(true)} icon={<Settings2 aria-hidden="true" />}>
            Elegir KPIs
          </Button>
        )}
      </div>
      {showSuggestedNote && <p className="text-base text-text-secondary">Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.</p>}
      {showWriteNote && <p className="text-base text-text-secondary">{writeBlocked}</p>}
      {kpisError ? (
        <Card>
          <CardMessage
            tone="error"
            onRetry={() => {
              onRetryKpis?.();
              headingRef.current?.focus();
            }}
          >
            No pudimos cargar tus KPIs.
          </CardMessage>
        </Card>
      ) : loading ? (
        <div aria-live="polite">
          <span className="sr-only">Cargando KPIs…</span>
          <div className={kpiGridClass(3)} aria-hidden="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <StatTile key={i} label="Cargando…" value={null} state="loading" />
            ))}
          </div>
        </div>
      ) : tiles.length === 0 ? (
        <Card titleAs="h3" title={isSaved ? "Las cifras que elegiste ya no están disponibles." : "Todavía no has elegido KPIs para esta startup."}>
          {!isSaved && <p className="text-base text-text-secondary">Elige hasta 12 cifras para ver de un vistazo cómo va tu startup.</p>}
          {writeBlocked && showWriteBlockedNote && <p className="text-base text-text-secondary">{writeBlocked}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" {...(writeBlocked ? { "aria-disabled": true, title: writeBlocked } : {})} disabled={!!writeBlocked} onClick={() => setPickerOpen(true)} icon={<Settings2 aria-hidden="true" />}>
              Elegir KPIs
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <div className={kpiGridClass(tiles.length)}>
            {tiles.map((m) =>
              tileFailed(m) ? (
                <StatTile key={m.id} label={m.name} value={null} state="error" />
              ) : (
                <KpiTile
                  key={m.id}
                  metric={m}
                  series={values[m.id] ?? {}}
                  monthLabel={monthLabel}
                  canLoad={!writeBlocked}
                  numberFormat={numberFormat}
                  onDetail={() => setDetail(m)}
                  currencies={currencies}
                  valuesByCurrency={valuesByCurrency}
                />
              ),
            )}
          </div>
          {anyFailed && (
            <CardMessage tone="error" onRetry={onRetry}>
              No pudimos calcular tus KPIs. Prueba de nuevo en unos segundos.
            </CardMessage>
          )}
        </>
      )}
      {detail && (
        <MetricInfoSheet
          metric={detail}
          onClose={() => setDetail(null)}
          history={Object.entries(values[detail.id] ?? {}).map(([p, value]) => ({ year: Number(p.slice(0, 4)), month: Number(p.slice(5, 7)), value }))}
          numberFormat={numberFormat}
          numberFormatLoading={false}
        />
      )}
      <KpiPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        metrics={metrics}
        selectedIds={selectedIds}
        defaultIds={defaultIds}
        saving={saving}
        onSave={onChangeSelected}
      />
    </section>
  );
}
