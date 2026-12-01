import { forwardRef, type AnchorHTMLAttributes, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { Slot, Slottable } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";
import styles from "./NavItem.module.css";

export interface NavItemProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  icon?: ReactNode;
  /** Página actual: fondo --nav-active-bg, borde e ícono en --accent; marca aria-current="page". */
  active?: boolean;
  disabled?: boolean;
  /** Pinta como ítem a su hijo (un NavLink o Link de react-router). */
  asChild?: boolean;
}

/** Ítem de navegación lateral. Lo que la persona no tiene permitido no se muestra: disabled es para lo temporal. */
export const NavItem = forwardRef<HTMLAnchorElement, NavItemProps>(function NavItem(
  { icon, active = false, disabled = false, asChild = false, className, children, onClick, href, ...props },
  ref,
) {
  const Comp = asChild ? Slot : "a";
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (disabled) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };
  return (
    <Comp
      ref={ref}
      href={disabled ? undefined : href}
      aria-current={active ? "page" : undefined}
      aria-disabled={disabled || undefined}
      role={disabled && !asChild ? "link" : undefined}
      tabIndex={disabled ? 0 : undefined}
      onClick={handleClick}
      className={cn(styles.item, "hit-target", className)}
      {...props}
    >
      {icon}
      <Slottable>{asChild ? children : <span className={styles.label}>{children}</span>}</Slottable>
    </Comp>
  );
});

export function NavList({ className, ...props }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={cn(styles.list, className)} {...props} />;
}
