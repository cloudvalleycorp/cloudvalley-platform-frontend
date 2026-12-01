import { Badge, type BadgeVariant } from "@/components/ds";
import { COMPLIANCE_STATUS_LABELS, type ComplianceStatus } from "@/lib/metricRequirements";

// Cada estado se distingue por ícono (success, warning, danger) y texto, nunca solo por color.
const VARIANTS: Record<ComplianceStatus, BadgeVariant> = {
  ok: "success",
  pending: "neutral",
  no_data: "warning",
  error: "danger",
  unfulfilled: "neutral",
  not_applicable: "neutral",
  not_required_then: "neutral",
  hidden: "neutral",
};

export function ComplianceStatusPill({ status, className }: { status: ComplianceStatus; className?: string }) {
  return (
    <Badge variant={VARIANTS[status]} className={className}>
      {COMPLIANCE_STATUS_LABELS[status]}
    </Badge>
  );
}
