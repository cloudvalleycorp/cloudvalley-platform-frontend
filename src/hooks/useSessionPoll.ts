import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Mientras `enabled`, refresca la sesión cada `intervalMs` y cuando la pestaña vuelve a estar a la vista.
 * Sirve para quien espera que lo acepten: apenas el servidor le da empresa o fondo, la pantalla cambia sola.
 */
export function useSessionPoll(enabled: boolean, intervalMs = 15_000) {
  const { refreshSession } = useAuth();
  // refreshSession cambia en cada render del proveedor: va por ref para no reiniciar el intervalo.
  const refreshRef = useRef(refreshSession);
  refreshRef.current = refreshSession;
  useEffect(() => {
    if (!enabled) return;
    let running = false;
    const tick = async () => {
      if (running || document.visibilityState === "hidden") return;
      running = true;
      try {
        await refreshRef.current();
      } finally {
        running = false;
      }
    };
    const id = window.setInterval(() => void tick(), intervalMs);
    const onVisible = () => void tick();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, intervalMs]);
}
