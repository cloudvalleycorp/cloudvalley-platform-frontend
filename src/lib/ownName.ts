import { API_BASE_URL } from "@/lib/apiConfig";

const MANAGE_USERS_URL = `${API_BASE_URL}/manage-users`;

export type OwnNameResult = { ok: boolean; status: number | null };

/** Guarda el nombre de la propia cuenta (`manage-users` PATCH). Lo usan el onboarding del dueño, el del fondo y la tarjeta de miembro. */
export async function saveOwnName(userId: string, fullName: string): Promise<OwnNameResult> {
  try {
    const res = await fetch(MANAGE_USERS_URL, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, full_name: fullName.trim() }),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: null };
  }
}
