import { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { withBrand } from "@/components/brand/BrandName";

type EmptyStateAction = {
  label: string;
  onClick: () => void;
  className?: string;
  disabled?: boolean;
  /** Un aviso de error no compite con la acción principal de la pantalla: pide "outline". */
  variant?: "default" | "outline";
};

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  bordered = true,
  compact = false,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  /** Set to false when nesting inside a container that already has its own border/card (e.g. DataTable). */
  bordered?: boolean;
  /** p-6 en vez de p-12. Siempre compacto cuando no tiene borde (vive dentro de una tarjeta). */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "text-center animate-fade-in",
        compact || !bordered ? "p-6" : "p-12",
        bordered && "border border-border rounded-card bg-surface-card",
        className,
      )}
    >
      {Icon && (
        <div className="mx-auto mb-4 flex h-btn-lg w-btn-lg items-center justify-center rounded-full bg-surface-sidebar">
          <Icon size={18} strokeWidth={1.5} className="text-text-secondary" />
        </div>
      )}
      <div className="text-base font-medium text-text">{withBrand(title)}</div>
      {description && (
        <p className="mt-1 text-base text-text-secondary max-w-surface-sm mx-auto">{withBrand(description)}</p>
      )}
      {/* Regla única: un solo botón lleno y, como mucho, un enlace. */}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-col items-center justify-center gap-1">
          {action && (
            // Dentro de una tarjeta (sin borde) nunca es lleno: la tarjeta ya tiene su propio acento.
            <Button size="sm" variant={action.variant ?? (bordered ? "default" : "outline")} className={action.className} disabled={action.disabled} aria-disabled={action.disabled || undefined} onClick={action.onClick}>
              {action.label}
            </Button>
          )}
          {secondaryAction && (
            <Button size="sm" variant="link" className={secondaryAction.className} onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
