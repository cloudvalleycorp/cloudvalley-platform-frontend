/**
 * Enlace "Volver" de una ficha de admin: si se llegó desde otra pantalla que lo pide en el estado del router (por ejemplo
 * "Planes y datos" con su período y filtro), vuelve ahí. Solo se aceptan rutas propias de admin.
 */
export function adminBackLink(state: unknown, fallback: { to: string; label: string }): { to: string; label: string } {
  const s = state as { backTo?: unknown; backLabel?: unknown } | null;
  return typeof s?.backTo === "string" && s.backTo.startsWith("/admin/") && typeof s.backLabel === "string"
    ? { to: s.backTo, label: s.backLabel }
    : fallback;
}
