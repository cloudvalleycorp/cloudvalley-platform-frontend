// Aviso del 401 repetido (un solo intento). Vive en .tsx porque la acción es un Button del design system.
// No importa navigation.ts: el texto y la limpieza del marcador llegan por parámetro (sin dependencia circular).
import { toast } from "sonner";
import { Button } from "@/components/ds";

export function showSessionRedirectBlockedToast(message: string, onRetry: () => void) {
  toast.error(message, {
    id: "session-redirect-blocked",
    position: "top-center",
    duration: 20000,
    style: { marginTop: "var(--app-header-h)" },
    action: (
      <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
        Reintentar
      </Button>
    ),
  });
}
