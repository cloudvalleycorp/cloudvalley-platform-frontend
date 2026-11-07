import { useNavigate } from "react-router-dom";
import { Compass } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { EmptyState } from "@/components/EmptyState";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Pantalla de un perfil que abrió una ruta de otro perfil (por ejemplo una startup en la pantalla del fondo).
 * Explica por qué no se ve y ofrece el camino a su pantalla de inicio. No muestra datos del usuario.
 */
export function WrongRoleScreen() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdmin = role === "admin";
  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12">
        <EmptyState
          icon={Compass}
          title="Esta pantalla es para fondos."
          description={isAdmin ? "Tu cuenta empieza en el panel de administración." : "Tu startup empieza en el Dashboard."}
          action={{ label: isAdmin ? "Ir al panel de administración" : "Ir al Dashboard", onClick: () => navigate(isAdmin ? "/admin" : "/dashboard") }}
        />
      </div>
    </AppLayout>
  );
}
