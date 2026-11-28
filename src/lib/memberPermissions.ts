import { API_BASE_URL } from "@/lib/apiConfig";

// Permisos del equipo (D70, D72): el dueño decide qué pueden hacer los miembros. Apagados por defecto.
// El servidor los evalúa en cada acción; acá solo se leen y se cambian (solo dueño y admin).
export const GET_MY_ORGANIZATION_URL = `${API_BASE_URL}/get-my-organization`;
export const UPDATE_MEMBER_PERMISSIONS_URL = `${API_BASE_URL}/update-member-permissions`;

export type MemberPermissions = { edit_values: boolean; publish: boolean };
export type MemberPermissionKey = keyof MemberPermissions;

export const NOT_YOURS_MESSAGE = "Esto lo gestiona quien administra tu startup.";

/** Lee `member_permissions` de get-my-organization. Solo booleanos estrictos: cualquier otra cosa es "no vino" (null). */
export function parseMemberPermissions(raw: unknown): MemberPermissions | null {
  const mp = (raw as { member_permissions?: unknown } | null | undefined)?.member_permissions as Record<string, unknown> | undefined;
  if (!mp || typeof mp.edit_values !== "boolean" || typeof mp.publish !== "boolean") return null;
  return { edit_values: mp.edit_values, publish: mp.publish };
}

export type UpdatePermissionsResult =
  | { ok: true; permissions: MemberPermissions }
  | { ok: false; status: number; message: string; unauthorized?: boolean };

export function updateErrorMessage(status: number): string {
  if (status === 403) return NOT_YOURS_MESSAGE;
  if (status === 404) return "No encontramos tu startup. Recarga la página y prueba de nuevo.";
  if (status === 503) return "No pudimos guardar el cambio en este momento. Prueba de nuevo en un minuto.";
  return "No pudimos guardar el cambio. Prueba de nuevo.";
}

export async function updateMemberPermissions(companyId: string, patch: Partial<MemberPermissions>): Promise<UpdatePermissionsResult> {
  let res: Response;
  try {
    res = await fetch(UPDATE_MEMBER_PERMISSIONS_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company_id: companyId, ...patch }),
    });
  } catch {
    return { ok: false, status: 0, message: "No pudimos guardar el cambio. Revisa tu conexión y prueba de nuevo." };
  }
  if (res.status === 401) return { ok: false, status: 401, message: "Tu sesión venció.", unauthorized: true };
  if (!res.ok) return { ok: false, status: res.status, message: updateErrorMessage(res.status) };
  const data = await res.json().catch(() => null);
  const permissions = parseMemberPermissions(data);
  // Un 200 sin los permisos confirmados no se da por guardado.
  if (!permissions) return { ok: false, status: res.status, message: "No pudimos confirmar el cambio. Recarga la página para ver cómo quedó." };
  return { ok: true, permissions };
}
