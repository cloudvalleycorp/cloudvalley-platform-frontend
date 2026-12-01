import { Badge, type BadgeVariant } from "@/components/ds";
import type { DocumentStatus } from "@/lib/dataRoom";

const CONFIG: Record<DocumentStatus, { label: string; variant: BadgeVariant }> = {
  missing: { label: "Falta", variant: "neutral" },
  uploaded: { label: "Subido", variant: "warning" },
  verified: { label: "Verificado", variant: "success" },
};

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const { label, variant } = CONFIG[status];
  return <Badge variant={variant}>{label}</Badge>;
}
