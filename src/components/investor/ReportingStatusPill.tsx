import { Badge, type BadgeVariant } from "@/components/ds";
import { REPORTING_STATUS_LABELS, type ReportingStatus } from "@/lib/portfolioIntelligence";

// Color y texto juntos, nunca solo color: success y warning llevan siempre ícono (Badge). "Sin datos" es un
// faltante, no un error: por eso no usa danger.
const VARIANTS: Record<ReportingStatus, BadgeVariant> = {
  up_to_date: "success",
  new_update: "neutral",
  needs_review: "warning",
  awaiting_update: "neutral",
  missing_data: "warning",
};

export function ReportingStatusPill({ status, className }: { status: ReportingStatus; className?: string }) {
  return (
    <Badge variant={VARIANTS[status]} className={className}>
      {REPORTING_STATUS_LABELS[status]}
    </Badge>
  );
}
