import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { titleWithName } from "@/lib/routeTitle";

/**
 * Pone "<nombre> | CloudValley" cuando la pantalla ya conoce el nombre (p. ej. la ficha de una startup).
 * Con nombre vacío no toca nada: queda el título genérico de RouteTitle. `scopeKey` (p. ej. el id)
 * vuelve a aplicar el título si cambia la entidad y RouteTitle lo reinició al navegar.
 */
export function useDocumentTitleFor(name: string | null | undefined, scopeKey?: string) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (name) document.title = titleWithName(name);
  }, [name, scopeKey, pathname]);
}
