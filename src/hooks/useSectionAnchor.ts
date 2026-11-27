import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

/** Id del elemento ancla de un bloque (`bloque-<id>`). */
export const sectionAnchorDomId = (id: string) => `bloque-${id}`;

/**
 * Ancla de bloque en la URL (`?bloque=<id>`): al cargar hace scroll al bloque y le da foco accesible.
 * Un valor que no está en `ids` se ignora sin error. `ready` permite esperar a que el bloque exista en el DOM.
 */
export function useSectionAnchor(ids: readonly string[], ready = true): string | null {
  const [params] = useSearchParams();
  const raw = params.get("bloque");
  const active = raw !== null && ids.includes(raw) ? raw : null;
  useEffect(() => {
    if (!active || !ready) return;
    const el = document.getElementById(sectionAnchorDomId(active));
    if (!el) return;
    el.scrollIntoView?.({ block: "start" });
    el.focus({ preventScroll: true });
  }, [active, ready]);
  return active;
}
