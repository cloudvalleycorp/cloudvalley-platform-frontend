import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { titleForPath } from "@/lib/routeTitle";

/** Actualiza document.title al cambiar de pantalla. */
export function RouteTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = titleForPath(pathname);
  }, [pathname]);
  return null;
}
