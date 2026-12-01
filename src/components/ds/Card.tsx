import { forwardRef, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { Slot } from "@radix-ui/react-slot";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";
import styles from "./Card.module.css";

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** Título de la tarjeta (Inter 500, --text-md, --text-secondary). */
  title?: ReactNode;
  /** Nivel del título; por defecto h2. */
  titleAs?: "h2" | "h3" | "h4";
}

/** Card estática o de lista. Para la lista, los hijos son <CardRow>. */
export const Card = forwardRef<HTMLElement, CardProps>(function Card({ title, titleAs: Title = "h2", className, children, ...props }, ref) {
  return (
    <section ref={ref} className={cn(styles.card, className)} {...props}>
      {title ? <Title className={styles.title}>{title}</Title> : null}
      {children}
    </section>
  );
});

export function CardRows({ className, ...props }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={cn(styles.rows, className)} {...props} />;
}

export function CardRow({ className, ...props }: HTMLAttributes<HTMLLIElement>) {
  return <li className={cn(styles.row, className)} {...props} />;
}

export interface InteractiveCardProps extends Omit<HTMLAttributes<HTMLButtonElement>, "title"> {
  title?: ReactNode;
  /** Pinta la tarjeta sobre su hijo (un <a> o un Link). Sin asChild es un <button>. */
  asChild?: boolean;
  disabled?: boolean;
}

/** Card interactiva: toda la tarjeta es un enlace o un botón. */
export const InteractiveCard = forwardRef<HTMLButtonElement, InteractiveCardProps>(function InteractiveCard(
  { title, asChild = false, disabled = false, className, children, ...props },
  ref,
) {
  const classes = cn(styles.card, styles.interactive, className);
  if (asChild) {
    return (
      <Slot ref={ref as Ref<HTMLElement>} className={classes} aria-disabled={disabled || undefined} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button ref={ref} type="button" className={classes} disabled={disabled} {...props}>
      {title ? <span className={styles.title}>{title}</span> : null}
      {children}
    </button>
  );
});

export interface CardMessageProps {
  /** error: ícono y texto en --danger, con reintento. empty: estado vacío. */
  tone: "error" | "empty";
  children: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
}

export function CardMessage({ tone, children, onRetry, retryLabel = "Reintentar" }: CardMessageProps) {
  return (
    <div className={styles.message} role={tone === "error" ? "alert" : undefined}>
      <span className={cn(styles.messageText, tone === "error" && styles.error)}>
        {tone === "error" ? <AlertCircle aria-hidden="true" /> : null}
        {children}
      </span>
      {onRetry ? (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
