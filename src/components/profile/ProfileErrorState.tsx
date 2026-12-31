import { AlertTriangle, WifiOff } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import type { ProfileFailureKind } from "@/lib/counterpartProfile";

const COPY: Record<ProfileFailureKind, { title: string; description: string; icon: typeof AlertTriangle }> = {
  // Un solo mensaje para todos los motivos: el servidor no distingue "no existe", "no conectada" ni "desconectada".
  unavailable: {
    title: "No pudimos mostrar este perfil.",
    description: "Puede que la conexión ya no esté activa.",
    icon: AlertTriangle,
  },
  rate_limited: {
    title: "Se hicieron demasiadas consultas en poco tiempo.",
    description: "Espera un momento y vuelve a intentarlo.",
    icon: AlertTriangle,
  },
  offline: {
    title: "No hay conexión a internet.",
    description: "Revisa tu conexión y vuelve a intentarlo.",
    icon: WifiOff,
  },
  forbidden: {
    title: "No es posible ver este perfil.",
    description: "La cuenta no pertenece a una organización.",
    icon: AlertTriangle,
  },
  service: {
    title: "No pudimos cargar el perfil.",
    description: "Puede ser un problema temporal del servicio. Vuelve a intentarlo en unos segundos.",
    icon: AlertTriangle,
  },
};

/**
 * Error de carga de un perfil. Con `unavailable` no hay reintento (no cambiaría nada) y se ofrece volver; con el resto
 * (red, límite, servicio) hay reintento. Nunca se muestran datos viejos junto a un error.
 */
export function ProfileErrorState({
  kind,
  onRetry,
  backLabel,
  onBack,
}: {
  kind: ProfileFailureKind;
  onRetry: () => void;
  backLabel: string;
  onBack: () => void;
}) {
  const c = COPY[kind];
  const retryable = kind !== "unavailable" && kind !== "forbidden";
  return (
    <div role="alert">
      <EmptyState
        icon={c.icon}
        title={c.title}
        description={c.description}
        action={retryable ? { label: "Reintentar", onClick: onRetry, variant: "outline", className: "min-h-control-touch" } : { label: backLabel, onClick: onBack, className: "min-h-control-touch" }}
        secondaryAction={retryable ? { label: backLabel, onClick: onBack, className: "min-h-control-touch" } : undefined}
      />
    </div>
  );
}
