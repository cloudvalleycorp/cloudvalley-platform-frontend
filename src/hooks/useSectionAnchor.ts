import { useEffect, type MutableRefObject } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

const USER_EVENTS = ["wheel", "touchstart", "keydown", "mousedown"] as const;
/** Tope (ms) para realinear el bloque mientras la página termina de cargar. */
export const REALIGN_MAX_MS = 4000;

/** Id del elemento ancla de un bloque (`bloque-<id>`). */
export const sectionAnchorDomId = (id: string) => `bloque-${id}`;

/**
 * Ancla de bloque en la URL: al cargar hace scroll al bloque y le da foco accesible.
 * El bloque sale de `fromPath` (derivado de la ruta, p. ej. `/settings/memoria`) y, si no hay, de `?bloque=<id>`.
 * Un valor que no está en `ids` se ignora sin error. `ready` permite esperar a que el bloque exista en el DOM.
 * `internalChange` (opcional): si `.current` es true, el cambio de URL lo hizo la propia página (p. ej. una pestaña): no hace scroll ni foco y baja la marca.
 * El efecto depende también de `location.key`: volver al mismo bloque con una navegación nueva vuelve a enfocarlo.
 */
export function useSectionAnchor(
  ids: readonly string[],
  ready = true,
  internalChange?: MutableRefObject<boolean>,
  fromPath: string | null = null,
): string | null {
  const location = useLocation();
  const [params] = useSearchParams();
  const raw = fromPath ?? params.get("bloque");
  const active = raw !== null && ids.includes(raw) ? raw : null;
  useEffect(() => {
    if (!active || !ready) return;
    if (internalChange?.current) {
      internalChange.current = false;
      return;
    }
    const el = document.getElementById(sectionAnchorDomId(active));
    if (!el) return;
    el.scrollIntoView?.({ block: "start" });
    el.focus({ preventScroll: true });
    // Las tarjetas de arriba terminan de cargar después y empujan el bloque: se vuelve a alinear mientras el contenido cambie de alto,
    // hasta la primera interacción del usuario o un tope corto. Se desconecta al desmontar o al cambiar de bloque.
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => el.scrollIntoView?.({ block: "start" }));
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    const stop = () => {
      ro.disconnect();
      window.clearTimeout(timer);
      USER_EVENTS.forEach((e) => window.removeEventListener(e, stop, true));
    };
    const timer = window.setTimeout(stop, REALIGN_MAX_MS);
    USER_EVENTS.forEach((e) => window.addEventListener(e, stop, { capture: true, passive: true }));
    return stop;
  }, [active, ready, location.key]);
  return active;
}
