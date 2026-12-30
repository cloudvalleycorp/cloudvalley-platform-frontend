import { useEffect } from "react";
import { redirectToLogin } from "@/lib/navigation";

/**
 * Si la carga falló con 401 (sesión vencida), recarga completa hacia /login conservando el destino en ?next=.
 * Una navegación interna dejaría al usuario viejo en memoria (AuthContext) y Login/Index lo devolverían: bucle.
 */
export function useUnauthorizedRedirect(status: number | null | undefined): void {
  useEffect(() => {
    if (status === 401) redirectToLogin();
  }, [status]);
}
