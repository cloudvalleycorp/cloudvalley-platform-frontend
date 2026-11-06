import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { SharedReportFreshness, SharedSnapshotSections } from "@/components/investor/SharedReportValues";
import type { MetricDef } from "@/lib/metrics";
import type { ReportSection, ShareMode, ValuesSnapshot } from "@/lib/financialReports";
import type { NumberFormat } from "@/lib/companySettings";

type Props = {
  unavailable: boolean;
  snapshotMissing: boolean;
  mode: ShareMode;
  sections: ReportSection[] | null;
  publishedAt: string | null;
  dataUpdatedAt: string | null;
  valuesSnapshot: ValuesSnapshot | null;
  metricById: Record<string, MetricDef>;
  periodStr: string;
  numberFormat: NumberFormat | null;
  timezone: string | null;
  /** Vista con los valores en vivo (Siempre al día), la de siempre. */
  renderLive: () => ReactNode;
};

// D55: lo que ve el fondo de un reporte compartido, según el modo del share. Estados de "ya no está" y
// "se está enviando una versión nueva" sin errores técnicos.
export function SharedReportView({
  unavailable,
  snapshotMissing,
  mode,
  sections,
  publishedAt,
  dataUpdatedAt,
  valuesSnapshot,
  metricById,
  periodStr,
  numberFormat,
  timezone,
  renderLive,
}: Props) {
  if (unavailable) {
    return <EmptyState icon={FileText} title="Ya no está disponible" description="La startup dejó de compartir este reporte." className="p-8" />;
  }
  if (snapshotMissing) {
    return (
      <EmptyState
        icon={FileText}
        title="Este reporte todavía no está disponible. La startup está enviando una versión nueva."
        className="p-8"
      />
    );
  }
  if (!sections || sections.length === 0) {
    return <EmptyState icon={FileText} title="Este update todavía no tiene secciones." className="p-8" />;
  }
  return (
    <div className="space-y-6">
      <SharedReportFreshness mode={mode} publishedAt={publishedAt} dataUpdatedAt={dataUpdatedAt} timezone={timezone} />
      {mode === "fixed" ? (
        <SharedSnapshotSections sections={sections} metricById={metricById} valuesSnapshot={valuesSnapshot} periodStr={periodStr} numberFormat={numberFormat} />
      ) : (
        renderLive()
      )}
    </div>
  );
}
