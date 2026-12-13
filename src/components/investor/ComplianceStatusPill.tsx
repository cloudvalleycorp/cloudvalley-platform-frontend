import { Badge, type BadgeVariant } from "@/components/ds";
import { COMPLIANCE_STATUS_LABELS, COMPLIANCE_UNFULFILLED_LABEL_BY_AUDIENCE, type ComplianceStatus } from "@/lib/metricRequirements";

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

// Para el fondo, "unfulfilled" se rotula distinto (mapa por audiencia en metricRequirements.ts).
export function ComplianceStatusPill({
  status,
  className,
  audience = "startup",
}: {
  status: ComplianceStatus;
  className?: string;
  audience?: "startup" | "fund";
}) {
  const label = status === "unfulfilled" ? COMPLIANCE_UNFULFILLED_LABEL_BY_AUDIENCE[audience] : COMPLIANCE_STATUS_LABELS[status];
  return (
    <Badge variant={VARIANTS[status]} className={className}>
      {label}
    </Badge>
  );
}
