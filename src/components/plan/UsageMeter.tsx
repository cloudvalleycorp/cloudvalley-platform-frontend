import { useId, type ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { usageLevel, type UsageInput, type UsageLevel } from "@/lib/usage";

// Medidor de uso reutilizable (consultas de IA, almacenamiento). Solo pinta lo que el servidor entrega:
// nunca infiere ni inventa una cifra. Sin cuenta regresiva ni alarma: el aviso cercano usa el tono de advertencia.

const STATUS_LABEL: Record<UsageLevel, string | null> = {
  normal: null,
  near: "Cerca del límite",
  exhausted: "Agotado",
  not_configured: null,
  unknown: null,
};

type Props = UsageInput & {
  /** Qué se mide, en palabras ("Consultas de IA de este mes"). Es el nombre accesible de la barra. */
  label: string;
  /** Frase principal con las cifras y la renovación. */
  summary: ReactNode;
  /** Texto extra (qué hacer). */
  note?: ReactNode;
  /** Formato de las cifras para el lector de pantalla (por defecto, número). */
  formatValue?: (n: number) => string;
  /** Versión chica para paneles (Asistente, carga de planillas). */
  compact?: boolean;
  className?: string;
  "data-testid"?: string;
};

export function UsageMeter({ label, summary, note, used, limit, notConfigured, formatValue = (n) => n.toLocaleString("es-AR"), compact = false, className, ...rest }: Props) {
  const labelId = useId();
  const level = usageLevel({ used, limit, notConfigured });
  const measurable = level === "normal" || level === "near" || level === "exhausted";
  const status = STATUS_LABEL[level];
  const percent = measurable ? (limit! === 0 ? 100 : Math.min(100, Math.round((used! / limit!) * 100))) : 0;
  const valueText = measurable ? `${formatValue(used!)} de ${formatValue(limit!)}${status ? `. ${status}` : ""}` : undefined;
  const warn = level === "near" || level === "exhausted";

  return (
    <div className={cn("space-y-1.5", className)} data-level={level} {...rest}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
        <span id={labelId} className={cn("font-medium text-foreground", compact ? "text-xs" : "text-sm")}>
          {label}
        </span>
        {status && (
          <span className={cn("inline-flex items-center gap-1 font-medium", compact ? "text-xs" : "text-xs", warn ? "text-warning-dark" : "text-muted-foreground")}>
            {warn ? <AlertTriangle size={12} aria-hidden="true" /> : <Info size={12} aria-hidden="true" />}
            {status}
          </span>
        )}
      </div>
      {measurable && (
        <Progress
          value={percent}
          max={100}
          aria-labelledby={labelId}
          aria-valuetext={valueText}
          className={cn(compact ? "h-1.5" : "h-2")}
          indicatorClassName={warn ? "bg-warning" : undefined}
        />
      )}
      <p className={cn("text-muted-foreground", compact ? "text-xs" : "text-sm")}>{summary}</p>
      {note && <p className={cn("text-foreground", compact ? "text-xs" : "text-sm")}>{note}</p>}
    </div>
  );
}
