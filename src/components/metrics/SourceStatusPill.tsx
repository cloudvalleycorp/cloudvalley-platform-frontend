import { Badge, type BadgeVariant } from "@/components/ds";
import { SOURCE_STATUS_LABELS, type SourceStatus } from "@/lib/dataFreshness";

// Mismo patrón que ReportingStatusPill.tsx (investor) — color y texto
// juntos, nunca solo color.
const VARIANTS: Record<SourceStatus, BadgeVariant> = {
  up_to_date: "success",
  recent: "neutral",
  stale: "warning",
  critical: "danger",
  never_synced: "danger",
  sync_error: "danger",
  reconnect_required: "danger",
};

export function SourceStatusPill({ status, className }: { status: SourceStatus; className?: string }) {
  return (
    <Badge variant={VARIANTS[status]} className={className}>
      {SOURCE_STATUS_LABELS[status]}
    </Badge>
  );
}
