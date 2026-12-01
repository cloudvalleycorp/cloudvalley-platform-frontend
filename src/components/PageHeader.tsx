import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { withBrand } from "@/components/brand/BrandName";
import styles from "@/components/PageHeader.module.css";

// El título de toda pantalla va en Instrument Serif cursiva (skill cloudvalley-brand, ADR-0003): un solo estilo para todos los roles,
// en PageHeader.module.css y solo con tokens. `size` se conserva por compatibilidad; ya no cambia el tamaño del título.
const TITLE_SIZE = { default: styles.title, compact: styles.title } as const;
const SUBTITLE_SIZE = { default: "text-base", compact: "text-base" } as const;

/** El h1 de una pantalla: unica copia del estilo del titulo (ADR-0028). Lo usa PageHeader y las cabeceras con una fila propia (Dashboard y editor de reportes). */
export function PageTitle({ children, size = "default" }: { children: ReactNode; size?: keyof typeof TITLE_SIZE }) {
  return <h1 className={TITLE_SIZE[size]}>{withBrand(children)}</h1>;
}

export function PageHeader({
  title,
  subtitle,
  action,
  className,
  size = "default",
  wrapActions = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
  size?: keyof typeof TITLE_SIZE;
  // Con muchas acciones (editor de reporte) los botones bajan de línea en vez
  // de empujar al título a una columna angosta. Por defecto no cambia nada.
  wrapActions?: boolean;
}) {
  return (
    <div className={cn("flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8", className)}>
      <div className="min-w-0">
        <PageTitle size={size}>{title}</PageTitle>
        {subtitle && <p className={cn(SUBTITLE_SIZE[size], "text-text-secondary mt-1")}>{withBrand(subtitle)}</p>}
      </div>
      {action && (
        <div
          className={cn(
            "flex items-center gap-2",
            wrapActions ? "flex-wrap justify-end min-w-0 sm:flex-1" : "sm:shrink-0"
          )}
        >
          {action}
        </div>
      )}
    </div>
  );
}
