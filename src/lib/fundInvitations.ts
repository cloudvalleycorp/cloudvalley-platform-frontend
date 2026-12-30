import type { FormLegalPayload } from "@/lib/legal";
import { API_BASE_URL } from "@/lib/apiConfig";
import { redirectToLogin } from "@/lib/navigation";

// Invitación de startups por el fondo. Contrato: docs/despliegue/mvp-invitacion-fondo.md, secciones 3.1 a 3.5.
// El token nunca viaja en la URL ni se registra en logs: preview y redeem son POST con JSON.

export const MANAGE_FUND_INVITATIONS_URL = `${API_BASE_URL}/manage-fund-invitations`;
export const FUND_INVITATION_URL = `${API_BASE_URL}/fund-invitation`;

/** Mensaje único del 404 `invitation_unavailable`: no distingue el motivo (no filtra el estado del fondo ni de la cuenta). */
export const INVITATION_UNAVAILABLE_MESSAGE =
  "No pudimos abrir esta invitación. Escríbele a quien te la envió.";

/** Contacto de soporte que acompaña al mensaje único (spec 8.2). */
export const INVITATION_SUPPORT_MESSAGE = "Si necesitas ayuda, escríbenos.";

export type CreateItemStatus = "sent" | "already_pending" | "invalid_email" | "fund_daily_limit" | "failed_to_send";
export type RevokeReasonCode = "wrong_email" | "no_longer_needed" | "other";

export type CreateItem = { email: string; status: CreateItemStatus; invitation_id?: string };
export type SlotsWarning = { free: number; pending: number };
export type CreateData = { results: CreateItem[]; warnings?: { slots?: SlotsWarning } };

export type FundInvitation = {
  invitation_id: string;
  email: string;
  status: string;
  created_at: string | null;
  expires_at: string | null;
  last_sent_at: string | null;
  send_count: number;
  created_by_name: string | null;
  delivery: string | null;
  attention: string | null;
  last_redeem_attempt_at: string | null;
  company_id: string | null;
  company_name: string | null;
  /** Solo lo recibe el admin. */
  admin_blocked_reason?: string | null;
};

export type ListData = {
  invitations: FundInvitation[];
  next_cursor: string | null;
  summary: Record<string, unknown>;
  quota: Record<string, unknown>;
};

export type ListParams = { status?: string; limit?: number; after?: string | null; fundId?: string };

export type PreviewData = { fund_name: string; inviter_name: string; email: string; expires_at: string };
export type RedeemData = { company_id: string; company_name: string; redirect: string };
export type RedeemInput = { token: string; startupName: string; fullName: string; legal?: FormLegalPayload };

// Un solo tipo (sin unión discriminada): el proyecto compila sin strictNullChecks y ahí la unión no se acota.
export type InvitationResult<T> = {
  ok: boolean;
  status: number;
  data: T | null;
  code: string | null;
  message: string;
  retryAfterSeconds: number | null;
};

const ERRORS: Record<string, string> = {
  invitation_unavailable: INVITATION_UNAVAILABLE_MESSAGE,
  owner_required: "Solo el dueño del fondo puede enviar, reenviar o revocar invitaciones.",
  too_many_emails: "Puedes invitar hasta 10 correos por vez.",
  invitations_disabled: "Las invitaciones no están habilitadas por ahora. Escribe al equipo de CloudValley si las necesitas.",
  fund_not_ready: "Tu fondo todavía no está listo para invitar. El equipo de CloudValley debe terminar su configuración.",
  plan_expired: "El plan de tu fondo venció, así que no se pueden enviar invitaciones. Contacta al equipo de CloudValley.",
  rate_limited: "Hiciste demasiados intentos. Vuelve a intentarlo en unos minutos.",
  resend_cooldown: "Esta invitación se envió hace muy poco. Espera un momento antes de reenviarla.",
  invitation_not_revocable: "Esta invitación ya fue aceptada y no se puede revocar. Para quitar la conexión, desconecta la startup.",
  invalid_cursor: "No pudimos leer la página siguiente. Recarga la lista.",
  validation_error: "Revisa los datos ingresados y prueba de nuevo.",
  startup_name_taken: "Ya existe una startup con ese nombre. Prueba con otro.",
  temporarily_unavailable: "No pudimos completar la operación ahora. Vuelve a intentarlo.",
  // Cohortes y enlaces del fondo (contrato de manage-fund-invitations y update-connection).
  cohort_name_taken: "Ya existe un batch con ese nombre. Elige otro.",
  too_many_cohorts: "Un fondo puede tener hasta 50 batches. Archiva o elimina alguno que no uses.",
  cohort_in_use: "Este batch está en uso. Archívalo en lugar de eliminarlo.",
  invalid_cohort_name: "El nombre del batch no es válido. Usa hasta 40 caracteres, sin saltos de línea ni caracteres especiales.",
  invalid_cohort: "Ese batch ya no está disponible. Recarga la lista y elige otro.",
  cohort_not_found: "No encontramos ese batch. Recarga la lista.",
  connection_not_found: "No encontramos esa conexión. Recarga la pantalla.",
  invalid_request: "No pudimos procesar la solicitud. Recarga la página y prueba de nuevo.",
  too_many_links: "Tu fondo ya tiene 5 enlaces activos. Revoca uno para crear otro.",
  link_not_found: "No encontramos ese enlace. Recarga la lista.",
  confirmation_required: "Confirma que las startups entrarán conectadas y ocuparán lugares para crear un enlace sin aprobación.",
  fund_inactive: "Tu fondo no está activo. Escribe a team@cloudvalley.vc.",
};

const NETWORK_MESSAGE = "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.";

function messageFor(status: number, code: string | null): string {
  if (code && ERRORS[code]) return ERRORS[code];
  if (status === 401) return "Tu sesión venció. Ingresa de nuevo para seguir.";
  if (status === 403) return "No tienes permiso para hacer esto.";
  if (status === 404) return "No encontramos esa invitación. Recarga la lista.";
  if (status === 429) return ERRORS.rate_limited;
  if (status === 503) return ERRORS.temporarily_unavailable;
  return "No pudimos completar la acción. Prueba de nuevo.";
}

/** `redirectOn401: false` para los pasos públicos (con token): ahí un 401 no significa "sesión vencida". */
type SendOptions = { redirectOn401?: boolean };

export async function send<T>(url: string, init: RequestInit, { redirectOn401 = true }: SendOptions = {}): Promise<InvitationResult<T>> {
  try {
    const res = await fetch(url, { ...init, credentials: "include" });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return { ok: true, status: res.status, data: body as T, code: null, message: "", retryAfterSeconds: null };
    // Sesión vencida: a /login conservando el destino, como en las demás pantallas; el mensaje cubre el instante previo.
    if (res.status === 401 && redirectOn401) redirectToLogin();
    const code = typeof body?.code === "string" ? body.code : null;
    const retry = typeof body?.retry_after_seconds === "number" ? body.retry_after_seconds : null;
    return { ok: false, status: res.status, data: null, code, message: messageFor(res.status, code), retryAfterSeconds: retry };
  } catch {
    // No se propaga el error original: no debe arrastrar datos del pedido (token) a logs ni a la interfaz.
    return { ok: false, status: 0, data: null, code: null, message: NETWORK_MESSAGE, retryAfterSeconds: null };
  }
}

export function postJson<T>(url: string, payload: Record<string, unknown>, options?: SendOptions) {
  return send<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, options);
}

export function createFundInvitations(emails: string[], cohortId?: string | null) {
  return postJson<CreateData>(MANAGE_FUND_INVITATIONS_URL, cohortId ? { action: "create", emails, cohort_id: cohortId } : { action: "create", emails });
}

export function listFundInvitations(params: ListParams = {}) {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.after) qs.set("after", params.after);
  if (params.fundId) qs.set("fund_id", params.fundId);
  const q = qs.toString();
  return send<ListData>(q ? `${MANAGE_FUND_INVITATIONS_URL}?${q}` : MANAGE_FUND_INVITATIONS_URL, {});
}

export function resendFundInvitation(id: string) {
  return postJson<Record<string, unknown>>(MANAGE_FUND_INVITATIONS_URL, { action: "resend", invitation_id: id });
}

export function revokeFundInvitation(id: string, reasonCode: string, note?: string) {
  const payload: Record<string, unknown> = { action: "revoke", invitation_id: id, reason_code: reasonCode };
  if (note) payload.note = note;
  return postJson<Record<string, unknown>>(MANAGE_FUND_INVITATIONS_URL, payload);
}

/** Revocación del admin (spec 3.4): lleva `reason` de 10 a 500 caracteres, no `reason_code`. */
export function revokeFundInvitationAsAdmin(id: string, reason: string) {
  return postJson<Record<string, unknown>>(MANAGE_FUND_INVITATIONS_URL, { action: "revoke", invitation_id: id, reason: reason.trim() });
}

/** Vista previa: no consume la invitación. El token va en el cuerpo, nunca en la URL. */
export function previewFundInvitation(token: string) {
  return postJson<PreviewData>(FUND_INVITATION_URL, { action: "preview", token }, { redirectOn401: false });
}

export function redeemFundInvitation(input: RedeemInput) {
  return postJson<RedeemData>(FUND_INVITATION_URL, {
    action: "redeem",
    token: input.token,
    startup_name: input.startupName,
    full_name: input.fullName,
    ...(input.legal ? { legal: input.legal } : {}),
  }, { redirectOn401: false });
}
