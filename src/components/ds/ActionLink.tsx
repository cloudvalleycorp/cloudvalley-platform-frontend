import { forwardRef, type AnchorHTMLAttributes, type MouseEvent } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";
import styles from "./ActionLink.module.css";

export interface ActionLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** Pinta como link de acción a su hijo (por ejemplo un Link de react-router). */
  asChild?: boolean;
  disabled?: boolean;
  /** Página actual: subrayado en el acento y aria-current. */
  current?: boolean;
}

/** Link de acción fuera de un párrafo. Para un enlace dentro de un texto corrido no se usa. */
export const ActionLink = forwardRef<HTMLAnchorElement, ActionLinkProps>(function ActionLink(
  { asChild = false, disabled = false, current = false, className, onClick, href, ...props },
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
      role={disabled && !asChild ? "link" : undefined}
      aria-disabled={disabled || undefined}
      aria-current={current ? "page" : undefined}
      tabIndex={disabled ? 0 : undefined}
      onClick={handleClick}
      className={cn(styles.link, "hit-target", className)}
      {...props}
    />
  );
});
