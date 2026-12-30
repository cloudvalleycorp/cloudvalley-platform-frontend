import type { MetricDef } from "@/lib/metrics";
import type { ReportSection, ShareMode, ValuesSnapshot } from "@/lib/financialReports";
import type { NumberFormat } from "@/lib/companySettings";
import { formatMetricNumber, formatMetricUnit } from "@/lib/formatAmount";
import { NOT_APPLICABLE_HELP, NOT_APPLICABLE_LABEL, notApplicable } from "@/lib/metricApplicability";
import { formatWhen } from "@/lib/recordHistory";
import { Card } from "@/components/ds";

// D55: la línea de frescura del reporte compartido. "Como lo enviaste" dice cuándo se envió y que quedó fija;
// "Siempre al día" dice cuándo cambiaron los datos por última vez (sin fecha, no muestra nada).
export function SharedReportFreshness({
  mode,
  publishedAt,
  dataUpdatedAt,
  timezone,
}: {
  mode: ShareMode;
  publishedAt: string | null;
  dataUpdatedAt: string | null;
  timezone: string | null;
}) {
  if (mode === "fixed") {
    const when = publishedAt ? formatWhen(publishedAt, timezone) : "";
    if (!when) return null;
    return <p className="text-base text-text-secondary">Enviado el {when}. Esta versión quedó fija.</p>;
  }
  const when = dataUpdatedAt ? formatWhen(dataUpdatedAt, timezone) : "";
  if (!when) return null;
  return <p className="text-base text-text-secondary">Actualizado el {when}</p>;
}

const isMoneyLike = (def: MetricDef) => def.value_type === "money" || (!!def.unit && /^[A-Z]{3}$/.test(def.unit));

// Clave "none": un monto sin moneda se dice "(sin moneda)", nunca USD. Una métrica que no es un monto (porcentaje,
// razón, meses, cantidad) no tiene moneda que faltar y usa su unidad.
function noCurrencyText(def: MetricDef, value: number, numberFormat: NumberFormat | null): string {
  if (isMoneyLike(def)) return `${formatMetricNumber(value, "(sin moneda)", numberFormat)} (sin moneda)`;
  return formatMetricUnit(value, def.unit, numberFormat);
}

type CellValue = { text: string; key: string; notApplicable?: boolean };

/**
 * Valores de una métrica en un período del snapshot. Un null, una métrica ausente o un período ausente es "Sin dato",
 * nunca 0. Con varias monedas se muestra cada una con su código, sin elegir ni sumar. La clave "none" es "sin moneda":
 * se muestra sin código y con la marca "(sin moneda)", nunca con la unidad de la definición ni como USD (el servidor
 * ya congela las calculadas bajo la moneda de su definición cuando es un código ISO).
 */
export function snapshotCells(
  def: MetricDef,
  byCurrency: Record<string, number | null> | undefined,
  numberFormat: NumberFormat | null
): CellValue[] {
  const entries = Object.entries(byCurrency ?? {}).filter(([, v]) => typeof v === "number" && Number.isFinite(v)) as [string, number][];
  return entries
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cur, value]) => {
      if (notApplicable(def, value)) return { key: cur, text: NOT_APPLICABLE_LABEL, notApplicable: true };
      return {
        key: cur,
        text: cur === "none" ? noCurrencyText(def, value, numberFormat) : `${cur} ${formatMetricNumber(value, cur, numberFormat)}`,
      };
    });
}

export function SharedSnapshotSections({
  sections,
  metricById,
  valuesSnapshot,
  periodStr,
  numberFormat,
}: {
  sections: ReportSection[];
  metricById: Record<string, MetricDef>;
  valuesSnapshot: ValuesSnapshot | null;
  periodStr: string;
  numberFormat: NumberFormat | null;
}) {
  const period = valuesSnapshot?.[periodStr] ?? {};
  return (
    <div className="space-y-8">
      {sections.map((section, i) => {
        const defs = section.blocks.map((b) => metricById[b.metric_id]).filter((d): d is MetricDef => !!d);
        // Una métrica que la startup ya no tiene no se oculta en silencio: se dice cuántas no se pueden mostrar.
        const missingCount = section.blocks.length - defs.length;
        return (
          <div key={i} className="space-y-4">
            <div>
              <h2 className="text-md font-medium">{section.title}</h2>
              {section.subtitle && <p className="text-base text-text-secondary mt-1">{section.subtitle}</p>}
            </div>
            {defs.length === 0 ? (
              <p className="text-base text-text-secondary">
                {missingCount > 0 ? "Las métricas de esta sección ya no están disponibles en la startup." : "Sin métricas en esta sección."}
              </p>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {defs.map((def) => {
                  const cells = snapshotCells(def, period[def.id], numberFormat);
                  return (
                    <Card key={def.id} title={def.name} titleAs="h3">
                      {cells.length === 0 ? (
                        <div className="text-md font-medium text-text-muted">Sin dato</div>
                      ) : (
                        <ul className="space-y-1">
                          {cells.map((c) =>
                            c.notApplicable ? (
                              <li key={c.key}>
                                <span className="block text-md font-medium text-text-secondary">{c.text}</span>
                                <span className="block text-xs text-text-secondary">{NOT_APPLICABLE_HELP}</span>
                              </li>
                            ) : (
                              <li key={c.key} className="font-display text-display-md font-normal tabular-nums tracking-heading leading-tight break-words">
                                {c.text}
                              </li>
                            )
                          )}
                        </ul>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
            {defs.length > 0 && missingCount > 0 && (
              <p className="text-base text-text-secondary">
                {missingCount === 1 ? "1 métrica de esta sección ya no está disponible en la startup." : `${missingCount} métricas de esta sección ya no están disponibles en la startup.`}
              </p>
            )}
            {/* La misma nota que sale en el PDF (ADR-0056), de la versión publicada. */}
            {section.notes?.trim() && <p className="text-base text-text whitespace-pre-line">{section.notes.trim()}</p>}
          </div>
        );
      })}
    </div>
  );
}
