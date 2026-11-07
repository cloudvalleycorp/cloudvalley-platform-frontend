import { useNavigate } from "react-router-dom";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { useAuth } from "@/contexts/AuthContext";

export type WrongRoleArea = "fund" | "startup" | "admin";

const AREA_TITLE: Record<WrongRoleArea, string> = {
  fund: "Esta pantalla es para fondos.",
  startup: "Esta pantalla es para startups.",
  admin: "Esta pantalla es para el equipo de administración.",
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
        title={AREA_TITLE[area]}
        description={home.description}
        action={{ label: home.label, onClick: () => navigate(home.path) }}
      />
    </div>
  );
}
