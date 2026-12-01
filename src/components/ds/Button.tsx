import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Slot, Slottable } from "@radix-ui/react-slot";
import { Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-solid";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary: styles.primary,
  secondary: styles.secondary,
  ghost: styles.ghost,
  danger: styles.danger,
  "danger-solid": styles.dangerSolid,
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Una sola primary por pantalla. danger-solid solo dentro del modal de confirmación. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Muestra un indicador, deshabilita y marca aria-busy. */
  loading?: boolean;
  /** Ícono al inicio. danger lleva el tacho por defecto. */
  icon?: ReactNode;
  /** Pinta como botón a su hijo (por ejemplo un Link de react-router). */
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading = false, icon, asChild = false, className, children, disabled, type, ...props },
  ref,
) {
  const Comp = asChild ? Slot : "button";
  const leading = loading ? (
    <Loader2 aria-hidden="true" />
  ) : (
    icon ?? (variant === "danger" ? <Trash2 aria-hidden="true" /> : null)
  );
  const inactive = disabled || loading;
  return (
    <Comp
      ref={ref}
      className={cn(styles.button, VARIANT[variant], size !== "md" && styles[size], "hit-target", className)}
      {...(asChild
        ? { "aria-disabled": inactive || undefined, tabIndex: inactive ? -1 : undefined }
        : { type: type ?? "button", disabled: inactive })}
      aria-busy={loading || undefined}
      {...props}
    >
      {leading}
      <Slottable>{children}</Slottable>
    </Comp>
  );
});

export interface IconButtonProps extends Omit<ButtonProps, "icon" | "children" | "size"> {
  /** Nombre accesible obligatorio: el botón no tiene texto visible. */
  label: string;
  icon: ReactNode;
  size?: "sm" | "md";
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, size = "md", className, loading, ...props },
  ref,
) {
  return (
    <Button
      ref={ref}
      size={size}
      aria-label={label}
      title={label}
      loading={loading}
      icon={loading ? undefined : icon}
      className={cn(styles.square, className)}
      {...props}
    />
  );
});
