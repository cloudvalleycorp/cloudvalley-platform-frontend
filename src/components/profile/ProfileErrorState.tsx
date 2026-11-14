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
    description: "Espere un momento y reintente.",
    icon: AlertTriangle,
  },
  offline: {
    title: "No hay conexión a internet.",
    description: "Verifique la red y reintente.",
    icon: WifiOff,
  },
  forbidden: {
    title: "No es posible ver este perfil.",
    description: "La cuenta no pertenece a una organización.",
    icon: AlertTriangle,
  },
  service: {
    title: "No pudimos cargar el perfil.",
    description: "Puede ser un problema temporal del servicio. Reintente en unos segundos.",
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
        action={retryable ? { label: "Reintentar", onClick: onRetry, className: "min-h-11" } : { label: backLabel, onClick: onBack, className: "min-h-11" }}
        secondaryAction={retryable ? { label: backLabel, onClick: onBack, className: "min-h-11" } : undefined}
      />
    </div>
  );
}
