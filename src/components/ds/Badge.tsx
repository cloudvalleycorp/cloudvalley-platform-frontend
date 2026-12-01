import type { HTMLAttributes, ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./Badge.module.css";

export type BadgeVariant = "neutral" | "context" | "success" | "warning" | "danger";

const DEFAULT_ICON: Partial<Record<BadgeVariant, ReactNode>> = {
  success: <CheckCircle2 aria-hidden="true" />,
  warning: <AlertTriangle aria-hidden="true" />,
  danger: <AlertCircle aria-hidden="true" />,
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** neutral (pill de área), context (cohorte o batch, en acento), success, warning y danger (siempre con ícono). */
  variant?: BadgeVariant;
  /** Reemplaza el ícono por defecto de success, warning y danger. */
  icon?: ReactNode;
}

export function Badge({ variant = "neutral", icon, className, children, ...props }: BadgeProps) {
  const shown = icon ?? DEFAULT_ICON[variant] ?? null;
  return (
    <span className={cn(styles.badge, styles[variant], className)} {...props}>
      {shown}
      <span className={styles.label}>{children}</span>
    </span>
  );
}
