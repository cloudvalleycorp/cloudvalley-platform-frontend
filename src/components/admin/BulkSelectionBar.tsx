import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./BulkSelectionBar.module.css";

/**
 * Acciones sobre las filas elegidas (ADM-17). Va `fixed` abajo: el que se desplaza es el documento (el shell usa min-h-screen),
 * así que `sticky` no la pega a la pantalla. En escritorio se corre el ancho del menú lateral (token --sidebar-w, que llega por
 * `--sidebar-width`; el ancho de íconos si el menú está colapsado; 0 si está oculto) para centrarse sobre el área de contenido; en móvil
 * el menú es un panel y no se desplaza. Con el Asistente abierto resta su ancho (--assistant-w): ver BulkSelectionBar.module.css.
 * Marcar una fila no mueve la tabla. El espacio final deja bajar hasta la última fila y la paginación sin que queden tapadas.
 */
export function BulkSelectionBar({ label, children }: { label: string; children: ReactNode }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  // Publica cuánto ocupa la barra (su alto más el margen inferior) para que los avisos (toast) se ubiquen sobre ella y no la tapen:
  // ver `--bulk-bar-clearance` en index.css. Con la barra desmontada la variable desaparece.
  useEffect(() => {
    const el = anchorRef.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--bulk-bar-clearance", `${el.offsetHeight + parseFloat(getComputedStyle(el).bottom || "0")}px`);
    publish();
    if (typeof ResizeObserver === "undefined") return () => root.style.removeProperty("--bulk-bar-clearance");
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--bulk-bar-clearance");
    };
  }, []);
  return (
    <>
      <div aria-hidden="true" data-testid="bulk-bar-spacer">
        <div className="h-12" />
        <div className="h-12" />
      </div>
      <div ref={anchorRef} data-testid="bulk-bar-anchor" className={cn("pointer-events-none fixed bottom-4 z-40 flex justify-center px-4", styles.anchor)}>
        <div
          role="region"
          aria-label="Acciones sobre la selección"
          className="pointer-events-auto flex w-max max-w-full flex-wrap items-center justify-center gap-3 rounded-btn border border-border-strong bg-pill-bg px-4 py-2 shadow-float"
        >
          <span className="text-base font-medium text-text" aria-live="polite">{label}</span>
          {children}
        </div>
      </div>
    </>
  );
}
