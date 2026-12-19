import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { titleForPath } from "@/lib/routeTitle";

/** Actualiza document.title al cambiar de pantalla. */
export function RouteTitle() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    document.title = titleForPath(pathname, search);
  }, [pathname, search]);
  return null;
}
