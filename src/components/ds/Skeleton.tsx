import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./Skeleton.module.css";

export type SkeletonWidth = "xs" | "sm" | "md" | "lg" | "full";

interface SkeletonCommon {
  /**
   * Qué se está cargando, en texto ("Cargando las métricas"). Si se pasa, el Skeleton se anuncia solo: role="status",
   * aria-busy y el texto oculto a la vista. Sin label queda oculto a la tecnología asistiva: úsalo dentro de un
   * SkeletonGroup o de un contenedor que ya diga que carga (por ejemplo StatTile con aria-busy).
   */
  label?: string;
  className?: string;
}

export type SkeletonProps = SkeletonCommon &
  (
    | {
        /** Línea de texto: label o valor en Inter. Ocupa el alto de línea del texto que reemplaza. */
        variant?: "text";
        size?: "xs" | "sm" | "base" | "md";
        width?: SkeletonWidth;
      }
    | {
        /** Cifra en la display: md en tarjeta (StatTile), lg en héroe. */
        variant: "value";
        size?: "md" | "lg";
        width?: SkeletonWidth;
      }
    | {
        /** Rótulos de un eje: x en fila bajo el área; y en columna de --chart-axis-w con el alto del gráfico. */
        variant: "axis";
        orientation?: "x" | "y";
        /** Solo eje y: el alto del gráfico al lado (--chart-h-lg o --chart-h-md). */
        size?: "lg" | "md";
        count?: number;
      }
    | {
        /** Leyenda de un gráfico: una entrada por serie, con el alto de un Button md (--btn-h-md) como la leyenda real. */
        variant: "legend";
        count?: number;
      }
    | {
        /** Área de dibujo de un gráfico con el alto de su token (--chart-h-lg, --chart-h-md o --chart-h-spark). */
        variant: "chart";
        size?: "lg" | "md" | "spark";
      }
  );

const bar = <span className={styles.bar} />;

function Line({ size, width }: { size: string; width?: SkeletonWidth }) {
  return <span className={cn(styles.line, styles[size], width && styles[`w-${width}`])}>{bar}</span>;
}

function Shape(props: SkeletonProps) {
  switch (props.variant) {
    case "value":
      return <Line size={`value-${props.size ?? "md"}`} width={props.width ?? (props.size === "lg" ? "md" : "sm")} />;
    case "axis": {
      const count = props.count ?? 4;
      const ticks = Array.from({ length: count }, (_, i) => <Line key={i} size="line-xs" />);
      return props.orientation === "y" ? (
        <span className={cn(styles.axisY, styles[`chart-${props.size ?? "lg"}`])}>{ticks}</span>
      ) : (
        <span className={styles.axisX}>{ticks}</span>
      );
    }
    case "legend":
      return (
        <span className={styles.legend}>
          {Array.from({ length: props.count ?? 2 }, (_, i) => (
            <span key={i} className={styles.legendItem}>
              <span className={cn(styles.bar, styles.swatch)} />
              <Line size="line-sm" />
            </span>
          ))}
        </span>
      );
    case "chart":
      return <span className={cn(styles.bar, styles.chart, styles[`chart-${props.size ?? "lg"}`])} />;
    default:
      return <Line size={`line-${props.size ?? "base"}`} width={props.width ?? "md"} />;
  }
}

/**
 * Patrón de carga para cifras y gráficos (components.md, Skeleton). Muestra la forma de lo que viene, nunca un número
 * con otro formato (ADR-0069). Respeta prefers-reduced-motion: sin pulso, el bloque queda fijo.
 */
export function Skeleton(props: SkeletonProps) {
  const { label, className } = props;
  const shape = <Shape {...props} />;
  if (!label)
    return (
      <span className={cn(styles.root, "animate-pulse motion-reduce:animate-none", className)} aria-hidden="true" data-skeleton="">
        {shape}
      </span>
    );
  return (
    <span className={cn(styles.root, className)} role="status" aria-busy="true" data-skeleton="">
      <span className="sr-only">{label}</span>
      <span className={cn(styles.root, "animate-pulse motion-reduce:animate-none")} aria-hidden="true">
        {shape}
      </span>
    </span>
  );
}

/**
 * Agrupa varios Skeleton sin label (por ejemplo leyenda, área y eje de un mismo gráfico) bajo un solo anuncio: un
 * role="status" con aria-busy y el texto de lo que carga. Así el lector de pantalla oye una vez "Cargando el gráfico",
 * no una vez por pieza.
 */
export function SkeletonGroup({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
