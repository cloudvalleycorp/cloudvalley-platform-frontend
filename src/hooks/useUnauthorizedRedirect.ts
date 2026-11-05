import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { loginUrlWithNext } from "@/lib/financialData";

/** Si la carga falló con 401 (sesión vencida), lleva a /login conservando el destino en ?next=. */
export function useUnauthorizedRedirect(status: number | null | undefined): void {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    if (status === 401) navigate(loginUrlWithNext(location.pathname + location.search), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
}
