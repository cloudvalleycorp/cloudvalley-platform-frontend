import { Badge } from "@/components/ds";

export function StatusBadge({
  isActive,
  activeLabel = "Activo",
  inactiveLabel = "Inactivo",
}: {
  isActive: boolean;
  activeLabel?: string;
  inactiveLabel?: string;
}) {
  return (
    <Badge variant={isActive ? "success" : "neutral"}>
      {isActive ? activeLabel : inactiveLabel}
    </Badge>
  );
}
