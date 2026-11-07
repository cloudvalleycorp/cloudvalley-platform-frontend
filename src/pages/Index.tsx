import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useStartup } from "@/hooks/useStartup";
import { LoadingState } from "@/components/LoadingState";
import { consumeNext } from "@/lib/navigation";

export default function Index() {
  const navigate = useNavigate();
  const { user, loading: authLoading, isOrgViewer, isAdmin, company_id } = useAuth();
  const { startup, loading: startupLoading } = useStartup();

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate("/login", { replace: true });
      return;
    }
    const next = consumeNext();
    if (next) {
      navigate(next, { replace: true });
      return;
    }
    if (isOrgViewer) {
      navigate("/overview", { replace: true });
      return;
    }
    if (isAdmin) {
      navigate("/admin", { replace: true });
      return;
    }
    // Todos los role="user" van al dashboard; si no tienen company asignada,
    // el propio Dashboard muestra el flujo "sin empresa".
    navigate("/dashboard", { replace: true });
  }, [authLoading, startupLoading, user, startup, isOrgViewer, isAdmin, company_id, navigate]);

  return <LoadingState variant="fullScreen" />;
}
