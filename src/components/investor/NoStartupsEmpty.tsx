import type { LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "@/components/EmptyState";
import { useAuth } from "@/contexts/AuthContext";
import { useFundInviteGate } from "@/lib/fundPlan";

/**
 * Vacío único de las pantallas del fondo sin startups conectadas (Overview, Portfolio, Tasks, Data Room).
 * Dueño: un solo botón lleno. "Invitar startup" mientras el servidor no reporte las invitaciones apagadas o bloqueadas;
 * si lo están, "Solicitar conexión". Miembro: solo texto, porque conectar startups es acción del dueño.
 */
export function NoStartupsEmpty({ icon }: { icon: LucideIcon }) {
  const { is_owner } = useAuth();
  const navigate = useNavigate();
  const isOwner = !!is_owner;
  const gate = useFundInviteGate(isOwner);
  const canInvite = isOwner && !gate.loading && gate.cause === null;
  return (
    <EmptyState
      icon={icon}
      title="Tu fondo todavía no tiene startups conectadas."
      description={
        !isOwner
          ? "El dueño del fondo conecta las startups desde Conexiones."
          : canInvite
            ? "Invita a tus startups por correo para empezar a ver lo que comparten."
            : "Solicita la conexión con una startup desde Conexiones."
      }
      action={
        !isOwner
          ? undefined
          : canInvite
            ? { label: "Invitar startup", onClick: () => navigate("/conexiones?invite_startup=1") }
            : { label: "Solicitar conexión", onClick: () => navigate("/conexiones") }
      }
    />
  );
}
