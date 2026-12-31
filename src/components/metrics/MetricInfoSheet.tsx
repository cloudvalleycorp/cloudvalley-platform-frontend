import { useMemo, useRef } from "react";
import { Pencil, Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button, Skeleton } from "@/components/ds";
import iconStyles from "@/styles/icon.module.css";
import { type MetricDef, type RawField } from "@/lib/metrics";
import { formatCardValue } from "@/lib/reportCardValue";
import { NOT_APPLICABLE_HELP, NOT_APPLICABLE_LABEL, notApplicable } from "@/lib/metricApplicability";
import type { NumberFormat } from "@/lib/companySettings";
import { MONTH_LABELS } from "@/lib/metricPeriod";
import { MetricHistoryChart, type MetricHistoryPoint } from "@/components/metrics/MetricHistoryChart";
import { MetricLineagePanel } from "@/components/metrics/MetricLineagePanel";
import { MetricVersionHistoryPanel } from "@/components/metrics/MetricVersionHistoryPanel";
import { MetricReadSummary } from "@/components/metrics/MetricReadSummary";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

export type { MetricHistoryPoint };

type Props = {
  metric: MetricDef | null;
  onClose: () => void;
  history?: MetricHistoryPoint[];
  // Solo lleva a editar (navega al editor de métricas estilo AppSheet, ver
  // Metrics.tsx) — eliminar vive exclusivamente ahí, un solo punto de
  // entrada para una acción destructiva en vez de repetirla en dos sheets.
  onEdit?: (m: MetricDef) => void;
  // Abre el PlatformAgentPanel (ver Metrics.tsx) con esta métrica
  // en uiContext.selectedMetricId (AssistantContext la guarda mientras el panel está abierto) — reemplaza al viejo "Explicar".
  onOpenAssistant?: (metricId: string) => void;
  // Lineage (rediseño AI-native, 2026-08-30) — opcionales para no romper
  // otros usos de este componente que todavía no los pasen; sin ellos
  // simplemente no se muestra la sección "Origen".
  allMetrics?: MetricDef[];
  rawFields?: RawField[];
  companyId?: string | null;
  // Para el desglose por fuente del lineage panel (valor de métricas
  // "input"/carga manual referenciadas dentro de una query multi-fuente) —
  // ver MetricLineagePanel. Opcional, sin cambiar nada si no se pasa.
  entries?: Record<string, Record<string, number>>;
  // Pedidos de fondos: con ellos "Dónde se usa" dice qué pedido cumple la métrica. Sin ellos esa parte se omite.
  fundRequired?: FundRequiredMetricRow[];
  // Quien mira puede cargar valores (dueño o miembro; no en solo lectura ni con la carga manual pausada): decide el texto del historial. Corregir valores (interruptor edit_values) es otra cosa. Editar la definición es otra cosa (onEdit).
  canLoadValues?: boolean;
  // Conectar una fuente es del dueño y de planes con planillas: sin esto no se ofrece el bloque.
  canConnectSource?: boolean;
  // Formato de numeración de la startup (ADR-0069); null = sin configurar, se lee como es.
  numberFormat: NumberFormat | null;
  // true mientras se carga ese formato: no se muestran cifras con un formato que puede no ser el suyo.
  numberFormatLoading: boolean;
};

export function MetricInfoSheet({ metric, onClose, history, onEdit, onOpenAssistant, canLoadValues = false, allMetrics, rawFields, companyId, entries, fundRequired, canConnectSource = false, numberFormat, numberFormatLoading }: Props) {
  const sorted = useMemo(
    () =>
      (history ?? [])
        .slice()
        .sort((a, b) => (a.year === b.year ? a.month - b.month : a.year - b.year)),
    [history]
  );

  // Al preguntar al Asistente la ficha (modal) se cierra y el foco debe quedar en el panel del Asistente, no volver al botón que abrió la ficha.
  const askedAssistant = useRef(false);

  return (
    <Sheet open={!!metric} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className="w-full sm:max-w-surface-lg overflow-y-auto"
        onCloseAutoFocus={(e) => {
          if (askedAssistant.current) {
            askedAssistant.current = false;
            e.preventDefault();
          }
        }}
      >
        <SheetHeader>
          <SheetTitle>{metric?.name}</SheetTitle>
          <SheetDescription className="sr-only">Detalle de la métrica {metric?.name}</SheetDescription>
        </SheetHeader>
        {metric && (
          <div className="mt-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs">
                {metric.unit && <span className="text-text-secondary">{metric.unit}</span>}
              </div>
              <div className="flex items-center gap-1">
                {onOpenAssistant && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      askedAssistant.current = true;
                      onOpenAssistant(metric.id);
                    }}
                  >
                    <Sparkles className={iconStyles.icon} aria-hidden="true" /> Preguntar al Asistente
                  </Button>
                )}
                {onEdit && (
                  <Button size="sm" variant="ghost" onClick={() => onEdit(metric)}>
                    <Pencil className={iconStyles.icon} aria-hidden="true" /> Editar
                  </Button>
                )}
              </div>
            </div>

            {metric.description && (
              <div>
                <h4 className="text-xs text-text-secondary mb-2">Qué es</h4>
                <p className="text-base">{metric.description}</p>
              </div>
            )}
            <MetricReadSummary metric={metric} allMetrics={allMetrics} fundRequired={fundRequired} />
            {sorted.length >= 2 && <MetricHistoryChart key={metric.id} metric={metric} history={history} size="sm" numberFormat={numberFormat} numberFormatLoading={numberFormatLoading} />}

            {history !== undefined && sorted.length === 0 && (
              <div className="text-xs text-text-secondary border border-dashed border-border rounded-btn p-3">
                Aquí verás la evolución de esta métrica, para saber si sube o baja. Todavía no hay valores en los últimos 12 meses.
              </div>
            )}

            {sorted.length === 1 && (
              <div className="text-xs text-text-secondary border border-dashed border-border rounded-btn p-3">
                {numberFormatLoading ? (
                  <Skeleton size="xs" width="full" label={`Cargando el valor de ${metric.name}`} />
                ) : (
                  <>
                    Hay un solo período cargado ({MONTH_LABELS[sorted[0].month - 1]} {sorted[0].year}:{" "}
                    {notApplicable(metric, sorted[0].value) ? NOT_APPLICABLE_LABEL : formatCardValue(sorted[0].value, metric.unit, numberFormat)}). {canLoadValues ? (metric.metric_type === "calculated" ? "Carga más meses de los datos que usa para ver la evolución." : "Carga más meses para ver la evolución.") : "La evolución aparece cuando haya más meses."}
                    {notApplicable(metric, sorted[0].value) && <span className="block mt-1">{NOT_APPLICABLE_HELP}</span>}
                  </>
                )}
              </div>
            )}

            {metric.why_it_matters && (
              <div>
                <h4 className="text-xs text-text-secondary mb-2">Por qué importa</h4>
                <p className="text-base">{metric.why_it_matters}</p>
              </div>
            )}
            {/* Antes esta métrica se quedaba en "carga a mano" sin ningún
                acceso directo — había que ir a Editar y encontrar la sección
                "Fuente de datos" a ciegas (ver AnnualGrid.tsx/InputsPanel.tsx
                para el mismo acceso desde la grilla). onEdit ya abre
                MetricPropertyPanel con esa sección expandida por default
                para este caso, ver MetricPropertyPanel.tsx. */}
            {metric.metric_type === "input" && !metric.source && onEdit && canConnectSource && (
              <div className="border border-dashed border-border rounded-btn p-3">
                <p className="text-base font-medium mb-1">¿Ya tienes este dato en una planilla?</p>
                <p className="text-xs text-text-secondary mb-2">
                  Si ya has conectado una fuente con este dato, no hace falta seguir cargándolo a mano.
                </p>
                <Button size="sm" variant="secondary" onClick={() => onEdit(metric)}>
                  Conectar con una fuente
                </Button>
              </div>
            )}
            {/* En una métrica de carga manual el origen ya lo dice el resumen de arriba: repetirlo aquí podía contradecirse. */}
            {allMetrics && rawFields && metric.metric_type !== "input" && (
              <MetricLineagePanel
                metric={metric}
                allMetrics={allMetrics}
                rawFields={rawFields}
                companyId={companyId ?? null}
                entries={entries}
                numberFormat={numberFormat}
              />
            )}
            {companyId && <MetricVersionHistoryPanel key={metric.id} metric={metric} companyId={companyId} />}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
