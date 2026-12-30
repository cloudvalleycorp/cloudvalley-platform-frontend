import { API_BASE_URL } from "@/lib/apiConfig";

// Cuenta autogestionable (D131): eliminar la propia cuenta y, para el dueño, la organización. No hay copia de datos. Nada se da por hecho hasta el 2xx del servidor; los errores se traducen por código.
export const DELETE_ACCOUNT_URL = `${API_BASE_URL}/delete-account`;
export const RESTORE_ACCOUNT_URL = `${API_BASE_URL}/restore-account`;
export const DELETE_ORGANIZATION_URL = `${API_BASE_URL}/delete-organization`;
/** Marca de un solo uso para avisar en /login que la cuenta se eliminó (el cierre de sesión recarga la página). */
export const ACCOUNT_DELETED_FLAG = "cv:account_deleted";
/** Fecha de borrado definitivo que se muestra en /login tras eliminar la cuenta. */
export const ACCOUNT_PURGE_KEY = "cv:account_purge_at";

export type DataFailure = "expired" | "recent_login_required" | "transfer_owner_first" | "rate_limited" | "invalid" | "session" | "forbidden" | "network" | "signout_failed" | "error";
export type DataResult<T = object> = ({ ok: true } & T) | { ok: false; reason: DataFailure };

type ErrorBody = { code?: unknown; error?: unknown } | null;

async function failureOf(res: Response): Promise<{ ok: false; reason: DataFailure }> {
  const data = (await res.json().catch(() => null)) as ErrorBody;
  const code = typeof data?.code === "string" ? data.code : typeof data?.error === "string" ? data.error : "";
  if (res.status === 403 && code === "recent_login_required") return { ok: false, reason: "recent_login_required" };
  if (res.status === 409 && code === "transfer_owner_first") return { ok: false, reason: "transfer_owner_first" };
  if (res.status === 410) return { ok: false, reason: "expired" };
  if (res.status === 429) return { ok: false, reason: "rate_limited" };
  if (res.status === 401) return { ok: false, reason: "session" };
  if (res.status === 403) return { ok: false, reason: "forbidden" };
  if (res.status === 400) return { ok: false, reason: "invalid" };
  return { ok: false, reason: "error" };
}

async function post(url: string, body: Record<string, unknown>): Promise<Response | null> {
  try {
    return await fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return null;
  }
}

/** POST /delete-account con el correo escrito como confirmación. */
export async function deleteOwnAccount(confirmEmail: string): Promise<DataResult<{ purgeAt: string | null }>> {
  const res = await post(DELETE_ACCOUNT_URL, { confirm_email: confirmEmail });
  if (!res) return { ok: false, reason: "network" };
  if (!res.ok) return failureOf(res);
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const raw = data?.purge_at ?? data?.purge_after ?? data?.purge_date ?? null;
  return { ok: true, purgeAt: typeof raw === "string" && !Number.isNaN(new Date(raw).getTime()) ? raw : null };
}

/** POST /restore-account: devuelve la cuenta eliminada a su estado normal mientras no pasen los 30 días. */
export async function restoreAccount(): Promise<DataResult> {
  const res = await post(RESTORE_ACCOUNT_URL, {});
  if (!res) return { ok: false, reason: "network" };
  return res.ok ? { ok: true } : failureOf(res);
}

/** POST /delete-organization con el nombre escrito como confirmación. Devuelve la fecha de borrado definitivo si el servidor la informa. */
export async function deleteOrganization(confirmName: string): Promise<DataResult<{ purgeAt: string | null }>> {
  const res = await post(DELETE_ORGANIZATION_URL, { confirm_name: confirmName });
  if (!res) return { ok: false, reason: "network" };
  if (!res.ok) return failureOf(res);
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const raw = data?.purge_at ?? data?.purge_date ?? data?.scheduled_deletion_at ?? null;
  return { ok: true, purgeAt: typeof raw === "string" && !Number.isNaN(new Date(raw).getTime()) ? raw : null };
}

/** Fecha larga en español de un instante ISO, o null si no es válida. */
export function formatPurgeDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

/** Texto visible de cada falla; `login` y `team` indican la salida que se ofrece junto al mensaje. */
export function failureMessage(reason: DataFailure): { text: string; action?: "login" | "team" | "home" } {
  switch (reason) {
    case "recent_login_required":
      return { text: "Por seguridad, vuelve a ingresar y repite el pedido.", action: "login" };
    case "expired":
      return { text: "El plazo para restaurar tu cuenta terminó. Si quieres volver a usar CloudValley, escríbenos." };
    case "session":
      return { text: "Tu sesión venció. Vuelve a ingresar y repite el pedido.", action: "login" };
    case "transfer_owner_first":
      return { text: "Antes de continuar, hazle dueño a otra persona de tu organización.", action: "team" };
    case "rate_limited":
      return { text: "Hiciste este pedido muy seguido. Prueba de nuevo en unos minutos." };
    case "forbidden":
      return { text: "Solo el dueño puede hacer este pedido." };
    case "invalid":
      return { text: "Lo que has escrito no coincide. Revísalo y prueba de nuevo." };
    case "network":
      return { text: "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo." };
    case "signout_failed":
      return { text: "Tu cuenta ya se eliminó. No pudimos cerrar la sesión en este dispositivo: pulsa Ir al inicio o cierra esta pestaña.", action: "home" };
    default:
      return { text: "No pudimos completar el pedido. Prueba de nuevo en unos minutos." };
  }
}
