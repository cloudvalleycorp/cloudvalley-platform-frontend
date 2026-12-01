import { useId, type HTMLAttributes } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./ProgressBar.module.css";

export interface ProgressBarProps {
  label: string;
  /** Avance. null es "Sin dato": sin relleno y distinto de 0 %. */
  value: number | null;
  max?: number;
  state?: "ready" | "error";
  errorMessage?: string;
  className?: string;
}

export function ProgressBar({ label, value, max = 100, state = "ready", errorMessage = "No se pudo cargar", className }: ProgressBarProps) {
  const labelId = useId();
  const known = state === "ready" && value !== null;
  const clamped = known ? Math.min(Math.max(value, 0), max) : 0;
  const pct = max > 0 ? Math.round((clamped / max) * 100) : 0;
  const text = state === "error" ? errorMessage : known ? `${pct}%` : "Sin dato";
  return (
    <div className={cn(styles.row, className)}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      <div
        className={styles.track}
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={known ? clamped : undefined}
        aria-valuetext={text}
      >
        {known ? <div className={styles.fill} style={{ width: `${pct}%` }} /> : null}
      </div>
      {state === "error" ? (
        <span className={cn(styles.value, styles.error)} role="alert">
          <AlertCircle aria-hidden="true" />
          {errorMessage}
        </span>
      ) : (
        <span className={cn(styles.value, !known && styles.empty)}>{text}</span>
      )}
    </div>
  );
}

export function ProgressGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn(styles.group, className)} {...props} />;
}
