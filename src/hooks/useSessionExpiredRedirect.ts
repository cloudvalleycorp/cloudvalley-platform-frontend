import { useEffect, useRef } from "react";
import { redirectToLogin } from "@/lib/navigation";

/**
 * Si la carga falló con 401 (sesión vencida), recarga completa hacia /login?next=.
 * La recarga vuelve a pedir get-session, así que no queda un usuario viejo en memoria
 * que haga rebotar /login de vuelta al destino (bucle). Se dispara una sola vez.
 */
export function useSessionExpiredRedirect(status: number | null | undefined): void {
  const done = useRef(false);
  useEffect(() => {
    if (status === 401 && !done.current) {
      done.current = true;
      redirectToLogin();
    }
  }, [status]);
}
