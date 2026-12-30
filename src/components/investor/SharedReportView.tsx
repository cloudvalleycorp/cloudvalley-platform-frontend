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

// D55: lo que ve el fondo de un reporte compartido, según el modo del share. Estados de "no disponible" sin errores técnicos
// y sin prometer lo que quizá no pase (por ejemplo, "se está enviando una versión nueva").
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
    return <EmptyState icon={FileText} title="Este Update no está disponible por ahora." description="Puede que la startup haya dejado de compartirlo. Elige otro Update o revisa el estado en Conexiones." className="p-8" />;
  }
  if (snapshotMissing) {
    return (
      <EmptyState
        icon={FileText}
        title="Este Update no está disponible por ahora."
        description="Vuelve a intentarlo más tarde."
        className="p-8"
      />
    );
  }
  if (!sections || sections.length === 0) {
    return <EmptyState icon={FileText} title="Este Update todavía no tiene secciones." className="p-8" />;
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
