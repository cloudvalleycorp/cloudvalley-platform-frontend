import { cn } from "@/lib/utils";
import styles from "./CountBadge.module.css";

export interface CountBadgeProps {
  /** Cantidad de pendientes. Con 0, negativo o un valor que no es un entero finito no se renderiza nada. */
  count: number;
  /**
   * Texto que oye el lector de pantalla, con el conteo real (no el tope): por ejemplo "12 por confirmar".
   * Lo arma la pantalla desde su catálogo de textos (en Memoria, `pending_badge`).
   */
  label: string;
  /** Tope visual: por encima se muestra "{max}+". Por defecto 9. */
  max?: number;
  /** inline: junto al texto de un ítem o pestaña. corner: sobre la esquina de un avatar (el padre debe ser `relative`). */
  placement?: "inline" | "corner";
  className?: string;
}

/**
 * Insignia numérica de pendientes (components.md, "CountBadge"). Tinta sobre fondo, nunca acento ni danger: es un
 * conteo, no un error ni un contexto. La cifra visible va oculta al lector; el `label` lleva el conteo completo.
 */
export function CountBadge({ count, label, max = 9, placement = "inline", className }: CountBadgeProps) {
  if (!Number.isFinite(count) || !Number.isInteger(count) || count <= 0) return null;
  const cap = Number.isInteger(max) && max > 0 ? max : 9;
  const shown = count > cap ? `${cap}+` : String(count);
  return (
    <span className={cn(styles.badge, placement === "corner" && styles.corner, placement === "corner" && count > cap && styles.wide, className)} data-count={count}>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
