import { useNavigate } from "react-router-dom";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { useAuth } from "@/contexts/AuthContext";

export type WrongRoleArea = "fund" | "startup" | "admin" | "account";

const ACCESS_TITLE = "No tienes acceso a esta pantalla.";

const AREA_NOTE: Record<WrongRoleArea, string> = {
  fund: "Es para fondos.",
  startup: "Es para startups.",
  admin: "Es para el equipo de administración.",
  account: "Es para startups y fondos.",
};

/** Inicio de cada perfil: a dónde ofrecemos volver. */
export function homeForRole(role: string | null | undefined): { path: string; label: string; description: string } {
  if (role === "admin") return { path: "/admin", label: "Ir al panel de administración", description: "Tu cuenta empieza en el panel de administración." };
  if (role === "investor") return { path: "/overview", label: "Ir al Overview", description: "Tu fondo empieza en el Overview." };
  return { path: "/dashboard", label: "Ir al Dashboard", description: "Tu startup empieza en el Dashboard." };
}

/** Contenido de la explicación, sin layout (AppLayout lo usa en lugar de redirigir en silencio). */
export function WrongRoleContent({ area = "fund" }: { area?: WrongRoleArea }) {
  const navigate = useNavigate();
  const { role } = useAuth();
  const home = homeForRole(role);
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12">
      <EmptyState
        icon={Compass}
        title={ACCESS_TITLE}
        description={`${AREA_NOTE[area]} ${home.description}`}
        action={{ label: home.label, onClick: () => navigate(home.path) }}
      />
    </div>
  );
}
