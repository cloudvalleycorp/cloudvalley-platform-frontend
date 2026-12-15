import { Link } from "react-router-dom";
import { ChevronRight, Info } from "lucide-react";
import { ActionLink, Badge, Card, CardMessage, CardRow, CardRows, type BadgeVariant } from "@/components/ds";
import { SkeletonSection } from "@/components/SkeletonSection";
import { SHEETS_VISIBLE } from "@/lib/features";
import type { HealthIssue, HealthIssueSeverity } from "@/lib/dataHealthIssues";

type Props = {
  issues: HealthIssue[];
  loading: boolean;
  /** Falló la lectura de alertas del servidor: no es lo mismo que no tener alertas. */
  error?: boolean;
  onRetry?: () => void;
};

// La gravedad se dice con ícono y texto (Badge del catálogo), nunca solo con color.
const SEVERITY: Record<HealthIssueSeverity, { label: string; variant: BadgeVariant }> = {
  critical: { label: "Crítica", variant: "danger" },
  warning: { label: "Atención", variant: "warning" },
  info: { label: "Aviso", variant: "neutral" },
};

// Solo la lista de alertas de datos. Se quitó el porcentaje de "confiables": era
// una heurística propia (penalización por severidad), no un dato de backend, y
// contradecía el readiness del Roadmap (auditoría P1-02).
export function DataReadinessSection({ issues, loading, error = false, onRetry }: Props) {
  // Sin alertas no se muestra una tarjeta "Todo en orden": no hay nada que la respalde.
  if (!loading && !error && issues.length === 0) return null;
  return (
    <Card title="Alertas de datos">
      {loading ? (
        <SkeletonSection rows={3} columns={1} />
      ) : (
        <>
          {error && (
            <CardMessage tone="error" onRetry={onRetry}>
              No pudimos cargar las alertas de datos. Prueba de nuevo en unos segundos.
            </CardMessage>
          )}
          <CardRows>
            {issues.slice(0, 6).map((issue) => {
              const { label, variant } = SEVERITY[issue.severity];
              const content = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium text-text">{issue.title}</span>
                    <span className="block text-base text-text-secondary">{issue.description}</span>
                  </span>
                  <Badge variant={variant} icon={issue.severity === "info" ? <Info aria-hidden="true" /> : undefined} className="shrink-0">
                    {label}
                  </Badge>
                  {issue.targetPath && <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-text-secondary" aria-hidden="true" />}
                </>
              );
              return (
                <CardRow key={issue.id}>
                  {issue.targetPath ? (
                    <Link to={issue.targetPath} className="flex w-full items-center gap-3 rounded-btn hover:bg-btn-ghost-hover-bg">
                      {content}
                    </Link>
                  ) : (
                    <span className="flex w-full items-center gap-3">{content}</span>
                  )}
                </CardRow>
              );
            })}
          </CardRows>
          {SHEETS_VISIBLE && issues.length > 6 && (
            <div>
              <ActionLink asChild>
                <Link to="/metrics?tab=health">Ver los {issues.length - 6} restantes en Salud de datos</Link>
              </ActionLink>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
