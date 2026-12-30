import { AlertTriangle } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

/**
 * Aviso de que la carga falló (no es un estado vacío). Reutiliza EmptyState con acción "Reintentar".
 * Con 403 no hay "Reintentar" (volver a pedir no cambia el permiso): la salida es el `forbiddenHint`.
 * `what` es el sustantivo con artículo: "los reportes", "los documentos".
 */
export function LoadError({
  what,
  status,
  onRetry,
  forbiddenHint = "Si crees que es un error, pide acceso al dueño de la startup.",
  bordered,
  className,
}: {
  what: string;
  status?: number | null;
  onRetry: () => void;
  /** Cierre del aviso de 403, según quién mira (founder o fondo). */
  forbiddenHint?: string;
  bordered?: boolean;
  className?: string;
}) {
  const forbidden = status === 403;
  const rateLimited = status === 429;
  return (
    <div role="alert">
      <EmptyState
        icon={AlertTriangle}
        title={`No pudimos cargar ${what}.`}
        description={
          forbidden
            ? `Tu usuario no tiene permiso para verlo. ${forbiddenHint}`
            : rateLimited
              ? "Hay demasiadas consultas seguidas. Espera un momento y reintenta."
              : "Puede ser un problema de conexión o del servidor. Prueba de nuevo en unos segundos."
        }
        action={forbidden ? undefined : { label: "Reintentar", onClick: onRetry, variant: "outline" }}
        bordered={bordered}
        className={className}
      />
    </div>
  );
}
