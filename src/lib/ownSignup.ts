import { API_BASE_URL } from "@/lib/apiConfig";

// Alta propia de la organización por una cuenta sin organización (spec mvp-planes-seats-y-cobros 6.4 startup y 6.5 fondo).
//
// Contrato real (org/manage-companies y org/manage-funds, acción `create_own`): POST `{action:"create_own", name, confirm:true}`.
// El servidor exige `confirm: true` (400 `confirmation_required` si falta) y rechaza cualquier otra clave (400 `invalid_request`):
// el rol, el tipo, el plan y el pagador nunca viajan desde aquí. Respuestas:
//   201 startup: {company_id, name, join_code, plan_valid_until?}  (Basic liberado sin vencimiento: el cliente no muestra fecha de fin)
//   201 fondo:   {fund_id, name, join_code}                                   (sin plan: queda pendiente hasta que el equipo lo active)
//   400 validation_error (texto del servidor) | 403 self_signup_disabled | 429 rate_limited | daily_limit_reached | 503 temporarily_unavailable
//   409 pending_membership_request | company_name_taken | fund_name_taken | plan_grant_unavailable
// Solo startup: salida del 409 `plan_grant_unavailable` con `fallback_basic: true` (backend f03feb6), que crea la startup con Basic y descarta el
// plan acordado; el 201 suma `plan_grant_discarded: true`. La marca NUNCA viaja por defecto: solo tras ese 409 y una confirmacion explicita.
// El limite es de 3 intentos por hora (el 409 inicial consume uno).
// Tras un 201 se llama a `refresh-session` (lo hace quien invoca) para que la cookie traiga la organización nueva.

export const CREATE_OWN_STARTUP_URL = `${API_BASE_URL}/manage-companies`;
export const CREATE_OWN_FUND_URL = `${API_BASE_URL}/manage-funds`;

export type CreateOwnKind = "startup" | "fund";
export type CreateOwnResult = {
  ok: boolean;
  status: number | null;
  code: string | null;
  message: string;
  /** El servidor creó la startup con Basic y descartó el plan acordado. */
  planGrantDiscarded?: boolean;
};

export const PENDING_MEMBERSHIP_MESSAGE =
  "Tienes una solicitud de unión pendiente. Espera su respuesta o escribe a team@cloudvalley.vc.";
export const PLAN_GRANT_UNAVAILABLE_MESSAGE = "El enlace con tu plan ya no está disponible. Escribe a team@cloudvalley.vc.";

/** Mensajes fijos por código. Solo `validation_error` muestra el texto del servidor (dice qué le pasa al nombre). */
export function describeCreateOwnError(
  status: number | null,
  code: string | null,
  serverMessage: string | null,
  kind: CreateOwnKind = "startup",
): string {
  const noun = kind === "fund" ? "un fondo" : "una startup";
  if (code === "self_signup_disabled") return "El registro está cerrado por ahora. Escribe a team@cloudvalley.vc.";
  if (code === "pending_membership_request") return PENDING_MEMBERSHIP_MESSAGE;
  if (code === "plan_grant_unavailable") return PLAN_GRANT_UNAVAILABLE_MESSAGE;
  if (code === "company_name_taken" || code === "fund_name_taken") return `Ya existe ${noun} con ese nombre. Prueba con otro.`;
  if (code === "validation_error" && serverMessage) return serverMessage;
  if (code === "daily_limit_reached") return "Hoy se alcanzó el máximo de registros. Vuelve a intentarlo mañana.";
  if (status === 429) return "Hiciste demasiados intentos. Espera una hora y prueba de nuevo.";
  if (status === 401) return "Tu sesión venció. Ingresa de nuevo para seguir.";
  if (status === 403) return "No puedes crear una organización con esta cuenta. Escribe a team@cloudvalley.vc.";
  if (status === 400) return "Revisa el nombre y prueba de nuevo.";
  return "No pudimos crear tu organización. Revisa tu conexión y prueba de nuevo.";
}

/** Códigos que se corrigen en el paso del nombre (el resto se reintenta o no tiene arreglo desde aquí). */
export function isNameProblem(res: Pick<CreateOwnResult, "code">): boolean {
  return res.code === "company_name_taken" || res.code === "fund_name_taken" || res.code === "validation_error";
}

export async function createOwnOrganization(kind: CreateOwnKind, name: string, options: { fallbackBasic?: boolean } = {}): Promise<CreateOwnResult> {
  try {
    const res = await fetch(kind === "startup" ? CREATE_OWN_STARTUP_URL : CREATE_OWN_FUND_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_own", name: name.trim(), confirm: true, ...(kind === "startup" && options.fallbackBasic ? { fallback_basic: true } : {}) }),
    });
    const data = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown; plan_grant_discarded?: unknown } | null;
    if (res.ok) return { ok: true, status: res.status, code: null, message: "", planGrantDiscarded: data?.plan_grant_discarded === true };
    const code = typeof data?.code === "string" ? data.code : null;
    const serverMessage = typeof data?.error === "string" ? data.error : null;
    return { ok: false, status: res.status, code, message: describeCreateOwnError(res.status, code, serverMessage, kind) };
  } catch {
    return { ok: false, status: null, code: null, message: describeCreateOwnError(null, null, null, kind) };
  }
}
