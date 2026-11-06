import type { MetricDef } from "@/lib/metrics";
import type { ReportSection, ShareMode, ValuesSnapshot } from "@/lib/financialReports";
import type { NumberFormat } from "@/lib/companySettings";
import { formatAmount, formatMetricUnit } from "@/lib/formatAmount";
import { formatWhen } from "@/lib/recordHistory";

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
    return <p className="text-xs text-muted-foreground">Enviado el {when}. Esta versión quedó fija.</p>;
  }
  const when = dataUpdatedAt ? formatWhen(dataUpdatedAt, timezone) : "";
  if (!when) return null;
  return <p className="text-xs text-muted-foreground">Actualizado el {when}</p>;
}

type CellValue = { text: string; key: string };

/**
 * Valores de una métrica en un período del snapshot. Un null, una métrica ausente o un período ausente es "Sin dato",
 * nunca 0. Con varias monedas se muestra cada una con su código, sin elegir ni sumar. La clave "none" (calculada o sin
 * moneda) se muestra con la unidad de su definición.
 */
export function snapshotCells(
  def: MetricDef,
  byCurrency: Record<string, number | null> | undefined,
  numberFormat: NumberFormat | null
): CellValue[] {
  const entries = Object.entries(byCurrency ?? {}).filter(([, v]) => typeof v === "number" && Number.isFinite(v)) as [string, number][];
  return entries
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cur, value]) => ({
      key: cur,
      text:
        cur === "none"
          ? formatMetricUnit(value, def.unit, numberFormat)
          : formatAmount(value, { numberFormat, valueType: "money", currency: cur }),
    }));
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
    <div className="space-y-10">
      {sections.map((section, i) => {
        const defs = section.blocks.map((b) => metricById[b.metric_id]).filter((d): d is MetricDef => !!d);
        return (
          <div key={i} className="space-y-4">
            <div>
              <h2 className="text-sm font-medium">{section.title}</h2>
              {section.subtitle && <p className="text-xs text-muted-foreground mt-0.5">{section.subtitle}</p>}
            </div>
            {defs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin métricas en esta sección.</p>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {defs.map((def) => {
                  const cells = snapshotCells(def, period[def.id], numberFormat);
                  return (
                    <div key={def.id} className="rounded-lg border border-border bg-surface p-4">
                      <div className="text-xs text-muted-foreground">{def.name}</div>
                      {cells.length === 0 ? (
                        <div className="mt-1 text-3xl font-medium tracking-tight text-muted-foreground">Sin dato</div>
                      ) : (
                        <ul className="mt-1 space-y-0.5">
                          {cells.map((c) => (
                            <li key={c.key} className="text-3xl font-medium tracking-tight">
                              {c.text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
