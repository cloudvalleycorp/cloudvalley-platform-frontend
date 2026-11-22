import { useAuth } from "@/contexts/AuthContext";
import { isReadOnlyNow, useReadOnlyState } from "@/lib/readOnly";

export const READ_ONLY_SHORT = "Tu startup está en solo lectura";
const OWNER_WHY = "Tu startup está en solo lectura. Para volver a cargar datos, pide un plan al equipo de CloudValley o conéctate con un fondo.";
const MEMBER_WHY = "Tu startup está en solo lectura. Pídele al dueño de tu startup que hable con el equipo de CloudValley o que la conecte con un fondo.";

/**
 * Hook único para deshabilitar controles de escritura con explicación (spec 6.7). Solo aplica a `role=user` con startup:
 * un fondo o un admin nunca quedan en solo lectura. Ocultar o deshabilitar no es autorización: el servidor igual rechaza con 403.
 *
 * Uso: `const ro = useReadOnly(); <Button {...ro.writeProps}>Subir</Button>` (agrega `disabled`, `aria-disabled` y `title`).
 * Para un control que ya tiene su propio `disabled`: `disabled={busy || ro.readOnly}`.
 * `explanation` es el texto para mostrar al lado del control (un `title` solo no lo lee el teclado ni el táctil).
 */
export function useReadOnly() {
  const { role, company_id, is_owner } = useAuth();
  const state = useReadOnlyState();
  const applies = role === "user" && !!company_id;
  const readOnly = applies && isReadOnlyNow(state);
  const explanation = readOnly ? (is_owner ? OWNER_WHY : MEMBER_WHY) : null;
  return {
    readOnly,
    reason: readOnly ? state.reason : null,
    explanation,
    writeProps: readOnly ? ({ disabled: true, "aria-disabled": true, title: explanation ?? READ_ONLY_SHORT } as const) : ({} as Record<string, never>),
  };
}
