import { Navigate, useLocation } from "react-router-dom";
import { loginUrlWithNext } from "@/lib/navigation";

/** Sin sesión: lleva a login conservando la ruta actual en ?next= (validada como ruta interna). */
export function LoginRedirect() {
  const { pathname, search } = useLocation();
  return <Navigate to={loginUrlWithNext(`${pathname}${search}`)} replace />;
}
