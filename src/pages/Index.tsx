import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { LoadingState } from "@/components/LoadingState";
import { consumeNext, loginUrlWithNext, pathAllowedForRole, roleHome, safeInternalPath, type AppRole } from "@/lib/navigation";

export default function Index() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextParam = params.get("next");
  const messageParam = params.get("message");
  const { user, loading: authLoading, isOrgViewer, isAdmin } = useAuth();

  useEffect(() => {
    if (authLoading) return;
    const next = safeInternalPath(nextParam);
    if (!user) {
      // Sin sesión: el destino viaja al login en ?next= (si es válido).
      navigate(next ? loginUrlWithNext(next) : "/login", { replace: true });
      return;
    }
    // El servidor redirige aquí tras confirmar el cambio de correo: se avisa una vez, solo con sesión, y se sigue al destino.
    if (messageParam === "email_updated") toast.success("Tu correo fue actualizado correctamente");
    const role: AppRole = isAdmin ? "admin" : isOrgViewer ? "investor" : "user";
    // Fuente principal: ?next= de la URL (el enlace de acceso vuelve a la raíz). Respaldo: la misma pestaña.
    const stored = consumeNext();
    const target = next ?? stored;
    if (target) {
      if (pathAllowedForRole(target, role)) {
        navigate(target, { replace: true });
        return;
      }
      toast.info("Ese enlace es de otro tipo de cuenta. Te llevamos a tu inicio.");
    }
    // Todos los role="user" van al dashboard; si no tienen company asignada,
    // el propio Dashboard muestra el flujo "sin empresa".
    navigate(roleHome(role), { replace: true });
  }, [authLoading, user, nextParam, messageParam, isOrgViewer, isAdmin, navigate]);

  return <LoadingState variant="fullScreen" />;
}
