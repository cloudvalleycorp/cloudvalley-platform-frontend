import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function SkeletonSection({
  rows = 5,
  columns = 3,
  className,
  label = "Cargando…",
}: {
  rows?: number;
  columns?: number;
  className?: string;
  /** Qué se carga, para el lector de pantalla ("Cargando tus métricas"). */
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn("border border-border rounded-btn bg-surface-card overflow-hidden animate-fade-in", className)}
    >
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="flex items-center gap-6 px-5 py-4 border-b border-border last:border-0"
        >
          {Array.from({ length: columns }, (_, col) => (
            <Skeleton
              key={col}
              className={cn("h-4", col === 0 ? "w-1/3" : "flex-1 max-w-field-md")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
