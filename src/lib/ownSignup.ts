import { API_BASE_URL } from "@/lib/apiConfig";

// Alta propia de la organización por una cuenta sin organización (spec mvp-planes-seats-y-cobros 6.4 startup y 6.5 fondo).
//
// TODO(2B, contrato de create_own): el servidor todavía responde 403 `self_signup_disabled` a estas dos acciones (D108). El contrato
// diseñado es `POST {action:"create_own", name}` sobre `manage-companies` (startup) y `manage-funds` (fondo), con 201 y luego
// `refresh-session`. Este cliente solo fija la URL y la forma del pedido para que los botones queden listos; cuando el backend
// publique el contrato real (códigos 409 `pending_membership_request`, 400 de nombre repetido, 429 del límite por persona), se ajustan
// los mensajes de `describeCreateOwnError` y se verifica contra el servidor. Hasta entonces el botón solo se ofrece si
// `get-session` trae `onboarding.can_create` (que hoy el servidor devuelve null mientras el interruptor esté apagado).

export const CREATE_OWN_STARTUP_URL = `${API_BASE_URL}/manage-companies`;
export const CREATE_OWN_FUND_URL = `${API_BASE_URL}/manage-funds`;

export type CreateOwnKind = "startup" | "fund";
export type CreateOwnResult = { ok: boolean; status: number | null; code: string | null; message: string };

export function describeCreateOwnError(status: number | null, code: string | null, serverMessage: string | null): string {
  if (code === "self_signup_disabled") return "El registro está cerrado por ahora. Escribe a team@cloudvalley.vc.";
  if (code === "pending_membership_request" && serverMessage) return serverMessage;
  if (status === 429) return "Hiciste demasiados intentos. Espera un rato y prueba de nuevo.";
  if (status === 400 && serverMessage) return serverMessage;
  if (status === 409 && serverMessage) return serverMessage;
  if (status === 401) return "Tu sesión venció. Ingresa de nuevo para seguir.";
  if (status === 403) return "No puedes crear una organización con esta cuenta. Escribe a team@cloudvalley.vc.";
  return "No pudimos crear tu organización. Revisa tu conexión y prueba de nuevo.";
}

export async function createOwnOrganization(kind: CreateOwnKind, name: string): Promise<CreateOwnResult> {
  try {
    const res = await fetch(kind === "startup" ? CREATE_OWN_STARTUP_URL : CREATE_OWN_FUND_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_own", name: name.trim() }),
    });
    if (res.ok) return { ok: true, status: res.status, code: null, message: "" };
    const data = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
    const code = typeof data?.code === "string" ? data.code : null;
    const serverMessage = typeof data?.error === "string" ? data.error : null;
    return { ok: false, status: res.status, code, message: describeCreateOwnError(res.status, code, serverMessage) };
  } catch {
    return { ok: false, status: null, code: null, message: describeCreateOwnError(null, null, null) };
  }
}
