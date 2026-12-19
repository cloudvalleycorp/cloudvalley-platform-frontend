import { useId, type HTMLAttributes } from "react";
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { clampPage, pageCount } from "@/lib/pagination";
import { Button } from "./Button";
import styles from "./Pagination.module.css";

// "es-AR" agrupa desde 4 cifras (5.951); "es" no (5951 junto a 12.345). Mismo criterio que los conteos de src/lib/aiCredits.ts.
const NUMBER = new Intl.NumberFormat("es-AR");

export interface PaginationProps extends Omit<HTMLAttributes<HTMLElement>, "onChange"> {
  /** Página actual, desde 1. Fuera de rango se lleva al rango válido. */
  page: number;
  /** Elementos por página (mayor que 0). */
  pageSize: number;
  /** Total de elementos del listado completo (no de la página). */
  total: number;
  onPageChange: (page: number) => void;
  /** Nombre accesible del bloque. Por defecto "Paginación"; si hay dos en la misma pantalla, cada uno dice cuál ("Paginación de documentos"). */
  label?: string;
  /** Mientras llega la página pedida: los botones no responden y el layout no cambia. */
  loading?: boolean;
  /** No se pudo cargar la página pedida. El texto dice qué pasó y qué hacer. Los botones siguen activos para ir a otra página; el reintento de la misma página lo pone la pantalla. */
  error?: string;
}

/**
 * Paginación del catálogo (components.md, "Pagination"). Controlada: no guarda la página.
 * - total 0: no se renderiza (el listado muestra su propio estado vacío).
 * - una sola página: solo el resumen, sin botones ni landmark de navegación.
 * - varias páginas: resumen, Anterior, "Página X de Y" (debajo de sm se ve "X de Y") y Siguiente, en un landmark navigation.
 * El resumen es el mismo <p aria-live> en los dos casos: el contenedor no cambia de elemento, así el rango nuevo se
 * anuncia también al pasar de varias páginas a una (por ejemplo al buscar).
 * Los límites y la carga usan aria-disabled (no disabled) para que el foco no se pierda al llegar a la última página.
 */
export function Pagination({ page, pageSize, total, onPageChange, label = "Paginación", loading = false, error, className, ...props }: PaginationProps) {
  const errorId = useId();
  const pages = pageCount(total, pageSize);
  if (pages === 0) return null;

  const current = clampPage(page, pages);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);
  const summary = `Mostrando ${NUMBER.format(from)} a ${NUMBER.format(to)} de ${NUMBER.format(total)}`;

  const multi = pages > 1;
  const prevOff = loading || current <= 1;
  const nextOff = loading || current >= pages;
  const go = (target: number, off: boolean) => () => {
    if (!off) onPageChange(target);
  };

  // Mismo <div> en las dos ramas (con role="navigation" solo si hay varias páginas). Si el contenedor pasara de <div>
  // a <nav>, React desmontaría el <p aria-live> y el lector de pantalla podría no anunciar el rango nuevo.
  return (
    <div
      role={multi ? "navigation" : undefined}
      aria-label={multi ? label : undefined}
      aria-busy={(multi && loading) || undefined}
      aria-describedby={multi && error ? errorId : undefined}
      className={cn(styles.pagination, className)}
      {...props}
    >
      <p className={styles.summary} aria-live="polite">
        {summary}
      </p>
      {multi ? (
        <>
          <div className={styles.controls}>
            <Button
              variant="secondary"
              size="sm"
              icon={<ChevronLeft aria-hidden="true" />}
              aria-disabled={prevOff || undefined}
              onClick={go(current - 1, prevOff)}
            >
              Anterior
            </Button>
            {/* Dos textos en la misma celda: el real y un fantasma invisible con la página más larga posible, que fija el
                ancho para que Anterior no se mueva al pasar de 9 a 10 o de 99 a 100. Debajo de sm el fantasma no se
                muestra, se ve "X de Y" y "Página" queda solo para el lector de pantalla. */}
            <span className={styles.status}>
              <span className={styles.statusText}>
                <span className="max-sm:sr-only">Página </span>
                {NUMBER.format(current)} de {NUMBER.format(pages)}
              </span>
              <span className={styles.statusGhost} aria-hidden="true">
                Página {NUMBER.format(pages)} de {NUMBER.format(pages)}
              </span>
            </span>
            <Button variant="secondary" size="sm" aria-disabled={nextOff || undefined} onClick={go(current + 1, nextOff)}>
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          {error ? (
            <p id={errorId} role="alert" className={styles.error}>
              <AlertCircle aria-hidden="true" />
              {error}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
