import { redirectToLogin } from "@/lib/navigation";
import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/apiConfig";
import { backendMessage } from "@/lib/apiErrors";

export const ACCEPT_INVITE_URL = `${API_BASE_URL}/accept-invite`;
export const REQUEST_MEMBERSHIP_URL = `${API_BASE_URL}/request-membership`;
export const LIST_MEMBERSHIP_REQUESTS_URL = `${API_BASE_URL}/list-membership-requests`;
export const DECIDE_MEMBERSHIP_URL = `${API_BASE_URL}/decide-membership`;
export const MANAGE_COMPANIES_URL = `${API_BASE_URL}/manage-companies`;
export const MANAGE_FUNDS_URL = `${API_BASE_URL}/manage-funds`;
export const LIST_USERS_URL = `${API_BASE_URL}/list-users`;
export const REMOVE_MEMBER_URL = `${API_BASE_URL}/remove-member`;
export const DECIDE_INVITATION_URL = `${API_BASE_URL}/decide-invitation`;
export const LIST_MY_INVITATIONS_URL = `${API_BASE_URL}/list-my-invitations`;
// Admin-only, confirmado y desplegado 2026-09-21 (Bloque 3 del plan de
// Admin) — distinto de create-invite-link: éste es para alguien que YA
// tiene cuenta pero perdió acceso (dispara un magic link real por correo,
// no devuelve una URL para copiar). create-invite-link sigue siendo el
// camino para gente nueva sin cuenta todavía.
export const RESEND_USER_ACCESS_URL = `${API_BASE_URL}/resend-user-access`;

export type PendingInvitation = {
  invitation_id: string;
  target_type: "company" | "fund";
  target_name: string;
  invited_by_name: string;
  expires_at: string;
};

// Companies are "startup" (feminine); funds are "fondo" (masculine) — these
// precomposed forms keep articles/possessives grammatically agreeing with each.
export function entityWords(isFund: boolean) {
  return {
    noun: isFund ? "fondo" : "startup",
    a: isFund ? "un" : "una",
    ofThe: isFund ? "del" : "de la",
    toThe: isFund ? "al" : "a la",
    demonstrative: isFund ? "este" : "esta",
    own: isFund ? "propio" : "propia",
    new_: isFund ? "nuevo" : "nueva",
    no: isFund ? "ningún" : "ninguna",
  };
}

/**
 * Users are more likely to paste the whole invite link ("Compartir enlace de
 * invitación" copies `${origin}/onboarding?code=XXXX`) than to manually pull the
 * bare code out of it. If the pasted value parses as a URL with a `code` param,
 * use that; otherwise treat it as an already-bare code.
 */
export function extractJoinCode(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const code = new URL(trimmed).searchParams.get("code");
      if (code) return code.trim().toUpperCase();
    } catch {
      // not a parseable URL — fall through and treat the whole thing as a code
    }
  }
  return trimmed.toUpperCase();
}

export type MembershipRequest = {
  request_id: string;
  email: string;
  full_name: string;
  target_type: "company" | "fund";
  target_name: string;
  requested_at: string;
};

const PENDING_MEMBERSHIP_KEY = "cv:pending_membership";

/**
 * Remembers, client-side, that a join request was sent — so screens like
 * NoMembershipScreen can show "solicitud enviada" after a reload instead of
 * the initial menu. Written from every place that calls request-membership
 * (NoMembershipScreen's own form and CodeInvite's auto-submit), read from
 * NoMembershipScreen. Not authoritative: it's just a local hint, cleared once
 * the session picks up a company_id/fund_id.
 */
export function rememberPendingMembership(code: string) {
  try {
    sessionStorage.setItem(PENDING_MEMBERSHIP_KEY, JSON.stringify({ code, requestedAt: Date.now() }));
  } catch {
    // ignore storage errors
  }
}

/** Intención de unión guardada antes del login (localStorage). Credencial de la persona: se borra al cambiar de identidad y al cerrar sesión. */
export const MEMBERSHIP_INTENT_KEY = "cv:membership_intent";
/** La intención de unirse guardada antes del enlace de acceso vence a la hora (igual que la solicitud pendiente). */
export const MEMBERSHIP_INTENT_TTL_MS = 60 * 60 * 1000;

export function forgetPendingMembership() {
  try {
    sessionStorage.removeItem(PENDING_MEMBERSHIP_KEY);
    localStorage.removeItem(PENDING_MEMBERSHIP_KEY); // valor de versiones anteriores
    localStorage.removeItem(MEMBERSHIP_INTENT_KEY); // al cerrar sesión no queda un código de unión en el navegador
  } catch {
    // ignore storage errors
  }
}

// El código de unión es una credencial de invitación: vive solo en sessionStorage y vence a la hora.
const PENDING_MEMBERSHIP_TTL_MS = 60 * 60 * 1000;

export function getPendingMembership(): { code: string; requestedAt: number } | null {
  try {
    // Versiones anteriores lo guardaban en localStorage: se borra y no se usa.
    localStorage.removeItem(PENDING_MEMBERSHIP_KEY);
    const raw = sessionStorage.getItem(PENDING_MEMBERSHIP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.code || typeof parsed.requestedAt !== "number" || Date.now() - parsed.requestedAt > PENDING_MEMBERSHIP_TTL_MS) {
      sessionStorage.removeItem(PENDING_MEMBERSHIP_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Central error handling for membership endpoints:
 * - 401 → redirect to /login
 * - 403 → toast de falta de permiso
 * - 400/409 → toast con la frase del servidor (`backendMessage`), nunca un código crudo
 * Returns true when handled (caller should abort). False when response is OK.
 */
export async function handleMembershipError(res: Response): Promise<boolean> {
  if (res.ok) return false;
  if (res.status === 401) {
    redirectToLogin();
    return true;
  }
  if (res.status === 403) {
    // `self_signup_disabled` (registro cerrado o cuenta sin permiso para crear): se explica con el contacto, nunca un error técnico.
    const data = await res.clone().json().catch(() => null);
    toast.error(
      data?.code === "self_signup_disabled"
        ? "El registro está cerrado por ahora o tu cuenta no puede crear una organización. Escríbenos a team@cloudvalley.vc."
        : "No tienes permiso para hacer esto. Pide acceso al dueño de tu organización.",
    );
    return true;
  }
  if (res.status === 400 || res.status === 409) {
    // El servidor manda `message` o un `error` en español llano; un `error` que es solo un código (duplicate_metric) nunca se muestra.
    const fallback = "No pudimos guardar el cambio. Revisa los datos y prueba de nuevo.";
    const data = await res.json().catch(() => null);
    toast.error(backendMessage(data, fallback));
    return true;
  }
  toast.error(
    res.status === 429
      ? "Hay demasiadas acciones seguidas. Espera un momento y prueba de nuevo."
      : "No pudimos completar la acción. Prueba de nuevo en unos segundos.",
  );
  return true;
}

/** 403 `rename_by_admin_only`: el nombre de la organización lo cambia el equipo de CloudValley. No es un error de guardado. */
export async function isRenameByAdminOnly(res: Response): Promise<boolean> {
  if (res.status !== 403) return false;
  try {
    const data = await res.clone().json();
    return data?.code === "rename_by_admin_only";
  } catch {
    return false;
  }
}

export const RENAME_BY_ADMIN_MESSAGE = "El nombre lo cambia el equipo de CloudValley. Escribe a team@cloudvalley.vc.";

/**
 * S-D1 (D98): manage-companies y manage-funds responden 409 `code: "profile_changed"` cuando el `expected_updated_at` enviado ya no
 * coincide con el perfil guardado (otra persona lo editó). Lee una copia del cuerpo para que, si no es ese caso, handleMembershipError
 * todavía pueda leerlo.
 */
export async function isProfileChangedConflict(res: Response): Promise<boolean> {
  if (res.status !== 409) return false;
  try {
    const data = await res.clone().json();
    return data?.code === "profile_changed";
  } catch {
    return false;
  }
}
// D73: aviso breve para quien invita y para quien recibe la invitación a una startup.
export const MEMBER_PERMISSIONS_NOTICE =
  "Como miembro vas a poder cargar valores y armar borradores de reportes. Lo que puedes corregir, publicar y enviar al fondo lo define quien administra tu startup.";

/**
 * D73: qué podrá hacer quien se una, según los permisos reales del equipo (D70, D72). Cada permiso se nombra solo si está encendido.
 * Lo que no está encendido queda en manos del dueño, y así se dice.
 */
export function memberPermissionsNotice(perms: { edit_values: boolean; publish: boolean }): string {
  const extra: string[] = [];
  if (perms.edit_values) extra.push("corregir valores cargados");
  if (perms.publish) extra.push("publicar y enviar reportes al fondo");
  const base = "Quien se una va a poder cargar valores y armar borradores de reportes.";
  if (extra.length === 0) return `${base} Corregir valores, publicar y enviar al fondo queda en tus manos.`;
  const list = extra.length === 2 ? `${extra[0]} y ${extra[1]}` : extra[0];
  return `${base} También va a poder ${list}.`;
}
