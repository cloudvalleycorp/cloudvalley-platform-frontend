/** Destino del evento del feed del admin, o null si no hay empresa o fondo al que ir (el evento no es un enlace). */
export function activityLinkTarget(e: { org_type?: string | null; org_id?: string | null }): string | null {
  const id = typeof e.org_id === "string" ? e.org_id.trim() : "";
  if (!id || id === "null" || id === "undefined") return null;
  return e.org_type === "fund" ? `/admin/funds/${encodeURIComponent(id)}` : `/admin/startup/${encodeURIComponent(id)}`;
}
