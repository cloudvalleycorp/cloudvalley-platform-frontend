import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { Button, Card, CardMessage, StatTile, type StatDelta } from "@/components/ds";
import { KpiPickerDialog } from "@/components/metrics/KpiPickerDialog";
import { formatMetricValue, latestReading, periodMonthName, type MetricDef } from "@/lib/metrics";
import { DASHBOARD_KPI_MAX, defaultDashboardKpiIds, type KpiSaveOutcome } from "@/lib/dashboardKpis";
import { compareWithPrevious, formatChangePercent } from "@/lib/variation";

type Props = {
  metrics: MetricDef[];
  selectedIds: string[];
  values: Record<string, Record<string, number>>;
  loading: boolean;
  monthLabel: string;
  saving: boolean;
  onChangeSelected: (ids: string[]) => Promise<KpiSaveOutcome>;
  /** Falló el cálculo: no es "sin dato". */
  error?: boolean;
  onRetry?: () => void;
  /** Texto de por qué no se puede cargar ni elegir (plan en solo lectura). null o ausente: se puede. */
  writeBlocked?: string | null;
};

function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Delta siempre neutro (skill cloudvalley-brand): flecha y texto, sin color según el signo.
// Misma regla en todo el producto (F.4): contra el mes calendario anterior, rotulado.
function KpiTile({ metric, series, monthLabel, canLoad }: { metric: MetricDef; series: Record<string, number>; monthLabel: string; canLoad: boolean }) {
  const navigate = useNavigate();
  const { period, current, stale } = latestReading(series);
  if (current == null && !canLoad) return <StatTile label={metric.name} value={null} context={`Sin dato en ${monthLabel}`} />;
  if (current == null) {
    // Sin dato la tarjeta entera lleva a cargarlo.
    return (
      <StatTile
        label={metric.name}
        value={null}
        context={`Cargar el dato de ${monthLabel}`}
        onOpen={() => navigate(`/metrics?tab=explorer&period=${currentPeriod()}&load=${encodeURIComponent(metric.id)}`)}
      />
    );
  }
  const comparison = period ? compareWithPrevious(series, period) : { change: null, label: null };
  const { change } = comparison;
  const delta: StatDelta =
    change == null
      ? { text: "Sin comparación" }
      : change === 0
        ? { text: `Sin cambios ${comparison.label}` }
        : { text: `${formatChangePercent(change)}% ${comparison.label}`, trend: change > 0 ? "up" : "down" };
  return (
    <StatTile
      label={metric.name}
      value={formatMetricValue(current, metric.unit)}
      delta={delta}
      context={stale && period ? `Dato de ${periodMonthName(period)}` : undefined}
    />
  );
}

const TILE_GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

export function CompanyHealthStrip({ metrics, selectedIds, values, loading, monthLabel, saving, onChangeSelected, error = false, onRetry, writeBlocked = null }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const byId = useMemo(() => new Map(metrics.map((m) => [m.id, m])), [metrics]);
  const tiles = selectedIds.map((id) => byId.get(id)).filter((m): m is MetricDef => m !== undefined);
  const defaultIds = useMemo(() => defaultDashboardKpiIds(metrics), [metrics]);
  const failed = !loading && error && tiles.length > 0;
  const someMissing = !loading && !error && tiles.some((m) => latestReading(values[m.id] ?? {}).current == null);

  return (
    <section aria-labelledby="kpis-titulo" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="kpis-titulo" className="text-md font-medium text-text-secondary">
          Cómo estamos
        </h2>
        {!writeBlocked && (
          <Button size="sm" onClick={() => setPickerOpen(true)} icon={<Settings2 aria-hidden="true" />}>
            {tiles.length === 0 && !loading ? "Elegir KPIs" : `KPIs (${tiles.length}/${DASHBOARD_KPI_MAX})`}
          </Button>
        )}
      </div>
      {loading ? (
        <div aria-live="polite">
          <span className="sr-only">Cargando KPIs…</span>
          <div className={TILE_GRID} aria-hidden="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <StatTile key={i} label="Cargando…" value={null} state="loading" />
            ))}
          </div>
        </div>
      ) : tiles.length === 0 ? (
        <Card titleAs="h3" title="Todavía no has elegido KPIs para esta startup.">
          <p className="text-base text-text-secondary">
            Aquí verás las cifras que elijas, con su cambio frente al período anterior, para saber de un vistazo cómo va tu startup.
          </p>
          {writeBlocked && <p className="text-base text-text-secondary">{writeBlocked}</p>}
          <div>
            <Button asChild variant="secondary" size="sm">
              <Link to="/metrics">Ir a Métricas</Link>
            </Button>
          </div>
        </Card>
      ) : failed ? (
        <>
          <div className={TILE_GRID}>
            {tiles.map((m) => (
              <StatTile key={m.id} label={m.name} value={null} state="error" />
            ))}
          </div>
          <CardMessage tone="error" onRetry={onRetry}>
            No pudimos calcular tus KPIs. Prueba de nuevo en unos segundos.
          </CardMessage>
        </>
      ) : (
        <div className={TILE_GRID}>
          {tiles.map((m) => (
            <KpiTile key={m.id} metric={m} series={values[m.id] ?? {}} monthLabel={monthLabel} canLoad={!writeBlocked} />
          ))}
        </div>
      )}
      {/* Se dice una sola vez, no en cada tarjeta. */}
      {someMissing && tiles.length > 0 && (
        <p className="text-base text-text-secondary">
          {writeBlocked ?? "Una cifra sin dato no cuenta como cero. Al cargarla verás su valor y cómo cambió."}
        </p>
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
