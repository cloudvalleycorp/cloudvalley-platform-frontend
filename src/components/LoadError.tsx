import { AlertTriangle } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

/**
 * Aviso de que la carga falló (no es un estado vacío). Reutiliza EmptyState con acción "Reintentar".
 * `what` es el sustantivo con artículo: "los reportes", "los documentos".
 */
export function LoadError({
  what,
  status,
  onRetry,
  bordered,
  className,
}: {
  what: string;
  status?: number | null;
  onRetry: () => void;
  bordered?: boolean;
  className?: string;
}) {
  const forbidden = status === 403;
  return (
    <div role="alert">
      <EmptyState
        icon={AlertTriangle}
        title={`No pudimos cargar ${what}.`}
        description={
          forbidden
            ? "Tu usuario no tiene permiso para verlo. Si creés que es un error, pedile acceso al dueño de la startup."
            : "Puede ser un problema de conexión o del servidor. Probá de nuevo en unos segundos."
        }
        action={{ label: "Reintentar", onClick: onRetry }}
        bordered={bordered}
        className={className}
      />
    </div>
  );
}
