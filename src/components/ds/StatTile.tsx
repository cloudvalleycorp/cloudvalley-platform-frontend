import type { ReactNode } from "react";
import { AlertCircle, ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "./Badge";
import { Card, InteractiveCard } from "./Card";
import { Skeleton } from "./Skeleton";
import styles from "./StatTile.module.css";

export interface StatDelta {
  text: string;
  /** Solo elige la flecha. El delta es siempre neutro (--text-secondary): signo o flecha y texto, sin color según el signo. */
  trend?: "up" | "down" | "neutral";
}

export interface StatTileProps {
  label: string;
  /** Cifra ya formateada. null es "Sin dato" (nunca 0). */
  value: string | null;
  /** Texto en lugar de "Sin dato" cuando value es null por otro motivo, por ejemplo "No aplica". */
  emptyLabel?: string;
  variant?: "card" | "hero";
  /** Solo héroe: texto en Inter después de la cifra, por ejemplo "/100". */
  suffix?: string;
  delta?: StatDelta;
  /** Contexto fijo bajo el label, por ejemplo "Calculada". */
  context?: string;
  state?: "ready" | "loading" | "error";
  errorMessage?: string;
  /** Si lleva a un detalle, la tarjeta entera es interactiva. */
  onOpen?: () => void;
  className?: string;
}

// La flecha se oculta a la tecnología asistiva; el sentido se dice con texto ("Sube", "Baja").
function DeltaIcon({ trend }: { trend: StatDelta["trend"] }) {
  if (trend === "up")
    return (
      <>
        <ArrowUp aria-hidden="true" />
        <span className="sr-only">Sube: </span>
      </>
    );
  if (trend === "down")
    return (
      <>
        <ArrowDown aria-hidden="true" />
        <span className="sr-only">Baja: </span>
      </>
    );
  return null;
}

export function StatTile({
  label,
  value,
  emptyLabel = "Sin dato",
  variant = "card",
  suffix,
  delta,
  context,
  state = "ready",
  errorMessage = "No se pudo cargar",
  onOpen,
  className,
}: StatTileProps) {
  const hero = variant === "hero";
  const trend = delta?.trend ?? "neutral";

  let figure: ReactNode;
  if (state === "loading") figure = <Skeleton variant="value" size={hero ? "lg" : "md"} width="sm" />;
  else if (state === "error")
    figure = (
      <span className={styles.error} role="alert">
        <AlertCircle aria-hidden="true" />
        {errorMessage}
      </span>
    );
  else if (value === null) figure = <span className={styles.empty}>{emptyLabel}</span>;
  else
    figure = (
      <span className={styles.figure} data-figure="">
        {value}
      </span>
    );

  const deltaNode =
    delta && state === "ready" && value !== null ? (
      hero ? (
        <Badge variant="neutral" icon={<DeltaIcon trend={trend} />}>
          {delta.text}
        </Badge>
      ) : (
        <span className={styles.delta}>
          <DeltaIcon trend={trend} />
          {delta.text}
        </span>
      )
    ) : null;

  // La flecha es la señal en reposo de que la tarjeta abre algo (en táctil no hay hover).
  const labelNode = (
    <span className={styles.label}>
      {label}
      {onOpen ? <ChevronRight className={styles.open} aria-hidden="true" /> : null}
    </span>
  );

  const body = hero ? (
    <span className={cn(styles.tile, styles.hero)} aria-busy={state === "loading" || undefined}>
      {labelNode}
      <span className={styles.heroRow}>
        {figure}
        {suffix && state === "ready" && value !== null ? <span className={styles.suffix}>{suffix}</span> : null}
        {deltaNode}
      </span>
      {context ? <span className={styles.delta}>{context}</span> : null}
    </span>
  ) : (
    <span className={styles.tile} aria-busy={state === "loading" || undefined}>
      <span className={styles.text}>
        {labelNode}
        {deltaNode}
        {context ? <span className={styles.delta}>{context}</span> : null}
        {/* Sin delta ni contexto se reserva la línea: las tarjetas de una grilla miden lo mismo. */}
        {!deltaNode && !context ? (
          <span className={styles.delta} aria-hidden="true">
            {" "}
          </span>
        ) : null}
      </span>
      {figure}
    </span>
  );

  if (onOpen) {
    return (
      <InteractiveCard className={cn(!hero && styles.compact, className)} onClick={onOpen}>
        {body}
      </InteractiveCard>
    );
  }
  return <Card className={cn(!hero && styles.compact, className)}>{body}</Card>;
}
