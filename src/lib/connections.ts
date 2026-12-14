import { API_BASE_URL } from "@/lib/apiConfig";
import type { ConnectionFundCohort, MyCohort } from "@/lib/fundCohorts";

export const REQUEST_CONNECTION_URL = `${API_BASE_URL}/request-connection`;
export const LIST_CONNECTIONS_URL = `${API_BASE_URL}/list-connections`;
export const DECIDE_CONNECTION_URL = `${API_BASE_URL}/decide-connection`;
export const UPDATE_CONNECTION_URL = `${API_BASE_URL}/update-connection`;
export const LIST_CONNECTION_TARGETS_URL = `${API_BASE_URL}/list-connection-targets`;

// "disconnected" confirmado en vivo 2026-09-22 vía list-all-connections (no
// estaba en el contrato original del Bloque 7) — resultado de la decisión
// "disconnect" sobre una conexión que estaba "connected", distinto de
// "cancelled" (retirar un pending propio) y "rejected" (rechazar un
// pending ajeno). list-connections (self-service) ya la filtra afuera de
// pending/connected sin necesitar un label — solo list-all-connections
// (admin) necesita mostrarla explícitamente.
// "expired": invitación del fondo que venció a los 30 días (etapa 1 del modelo comercial, D89).
export type ConnectionStatus = "pending" | "connected" | "rejected" | "cancelled" | "disconnected" | "expired";
export type ConnectionDirection = "sent" | "received";
export type ConnectionDecision = "approve" | "reject" | "cancel" | "disconnect";

export type Connection = {
  connection_id: string;
  status: ConnectionStatus;
  direction: ConnectionDirection;
  counterpart_id: string;
  counterpart_name: string;
  counterpart_type: "company" | "fund";
  message: string | null;
  requested_by_name: string;
  created_at: string;
  responded_at: string | null;
  batch: string | null;
  year: number | null;
  // Bonus entregado por backend junto al paquete de logos/perfil de fondo
  // (2026-09-19, sin pedirlo puntualmente) — logo con el mismo criterio de
  // signed URL ~60min y tope de 60 por listado que portfolio_companies.
  counterpart_logo_url: string | null;
  counterpart_vertical: string | null;
  counterpart_website_url: string | null;
  counterpart_linkedin_url: string | null;
  // Cohorte del fondo (lado fondo): su etiqueta para esta startup. Nunca sale a otros fondos ni al perfil de la contraparte.
  fund_cohort?: ConnectionFundCohort | null;
  // Lado startup: su cohorte en ese fondo y las cohortes activas de ESE fondo para elegir (solo si la conexión está activa).
  my_cohort?: MyCohort | null;
  cohort_options?: MyCohort[];
};

export type ConnectionTarget = { id: string; name: string };

// Admin-only, confirmado y desplegado 2026-09-21 (Bloque 7 del plan de
// Admin) — a diferencia de list-connections (scopeado a la sesión de un
// usuario, con "direction"/"counterpart_*" relativos a "yo"), acá no hay un
// "yo" implícito: siempre viene company_id Y fund_id explícitos. Reemplaza
// tener que abrir fondo por fondo para ver pending/rejected/cancelled.
export const LIST_ALL_CONNECTIONS_URL = `${API_BASE_URL}/list-all-connections`;

export type AdminConnection = {
  connection_id: string;
  status: ConnectionStatus;
  company_id: string;
  company_name: string;
  fund_id: string;
  fund_name: string;
  requested_by_org_type: "company" | "fund";
  message: string | null;
  batch: string | null;
  year: number | null;
  requested_by_name: string;
  created_at: string;
  responded_at: string | null;
  // Hasta 60 logos firmados por respuesta (mismo tope que el resto de listas
  // de la plataforma) — más allá de eso vienen null, el resto de los datos
  // completo igual.
  company_logo_url: string | null;
  company_vertical: string | null;
  company_website_url: string | null;
  company_linkedin_url: string | null;
  fund_logo_url: string | null;
  fund_vertical: string | null;
  fund_website_url: string | null;
  fund_linkedin_url: string | null;
};

// ---------------------------------------------------------------------------
// Errores de conexión por actor (modelo comercial, etapa 1; ver mvp-modelo-comercial.md 14.1 y 18.3)
//
// El servidor manda `{error, code}`. Cada actor ve su propio texto:
// - La startup NUNCA ve el tope ni el plan del fondo: solo "Pendiente de aprobación del fondo" o una invitación no vigente.
// - El fondo (trato de tú, D104) y el admin ven la causa exacta.
// ---------------------------------------------------------------------------

export type ConnectionActor = "startup" | "fund" | "admin";

export type ConnectionFailure = {
  status: number;
  code: string | null;
  /** Solo para el admin: cap_reached, fund_plan_missing o fund_plan_invalid. */
  detail: string | null;
  /** Texto del servidor para un 400 de validación (frase en español). */
  message: string | null;
};

export async function readConnectionFailure(res: Response): Promise<ConnectionFailure> {
  const body = (await res.json().catch(() => null)) as { code?: unknown; detail?: unknown; error?: unknown } | null;
  return {
    status: res.status,
    code: typeof body?.code === "string" ? body.code : null,
    detail: typeof body?.detail === "string" ? body.detail : null,
    message: res.status === 400 && typeof body?.error === "string" && /\s/.test(body.error.trim()) ? body.error : null,
  };
}

// Estas constantes se usan también en Conexiones (aprobar, invitar): cada una debe entenderse sola, fuera de "Tu plan".
// Contacto único para todo lo que pasa por el equipo: un mismo correo en todos los avisos del plan del fondo.
export const CONTACT_EMAIL = "team@cloudvalley.vc";
// Cada causa se arma con lo que pasó (BASE) y lo que puede hacer el dueño (OWNER). El miembro no puede actuar: lee BASE y la pista de pedírselo al dueño.
export const FUND_CAP_BASE = "Llegaste al máximo de startups conectadas de tu plan.";
export const FUND_PLAN_EXPIRED_BASE = "El plan de tu fondo venció. No puedes conectar startups nuevas.";
export const FUND_PLAN_MISSING_BASE = "Tu fondo todavía no tiene un plan configurado.";
export const FUND_CAP_OWNER = `Para ampliarlo, escribe a ${CONTACT_EMAIL}.`;
export const FUND_PLAN_EXPIRED_OWNER = `Para renovarlo, escribe a ${CONTACT_EMAIL}.`;
export const FUND_PLAN_MISSING_OWNER = `Escribe a ${CONTACT_EMAIL} y lo configuramos.`;
export const FUND_MEMBER_ASK = "Pídele al dueño de tu fondo que lo gestione.";
export const FUND_CAP_CAUSE = `${FUND_CAP_BASE} ${FUND_CAP_OWNER}`;
export const FUND_PLAN_EXPIRED_CAUSE = `${FUND_PLAN_EXPIRED_BASE} ${FUND_PLAN_EXPIRED_OWNER}`;
export const FUND_PLAN_MISSING_CAUSE = `${FUND_PLAN_MISSING_BASE} ${FUND_PLAN_MISSING_OWNER}`;
export const STARTUP_INVITATION_UNAVAILABLE = "Esta invitación ya no está vigente. Pídele al fondo que la reenvíe.";
export const STARTUP_PENDING_APPROVAL = "Pendiente de aprobación del fondo";

const ADMIN_DETAIL: Record<string, string> = {
  cap_reached: "El fondo alcanzó su tope de startups conectadas.",
  fund_plan_missing: "El fondo no tiene plan ni tope cargado.",
  fund_plan_invalid: "El plan del fondo tiene datos inválidos. Revísalo en su ficha.",
};

/** ¿Es un error de tope que el admin puede sobrescribir con motivo ("conectar igual")? */
export function isCapReached(f: ConnectionFailure): boolean {
  return f.status === 409 && f.code === "connection_limit_reached";
}

/** ¿Se puede volver a intentar tal cual? */
export function isRetryableConnectionFailure(f: ConnectionFailure): boolean {
  return f.status === 503 || f.code === "temporarily_unavailable";
}

export function connectionFailureMessage(f: ConnectionFailure, actor: ConnectionActor): string {
  const retry = isRetryableConnectionFailure(f);
  // A la startup nunca se le muestra un texto libre del servidor: podría traer datos del fondo (tope, plan).
  if (f.message && !f.code && actor !== "startup") return f.message;
  if (actor === "startup") {
    // La startup recibe `invitation_unavailable` en lugar de tope y plan vencido. Si por algún motivo llegara otro código del
    // modelo comercial, no se explica: se muestra un texto genérico que no revela nada del fondo.
    if (f.code === "invitation_unavailable") return STARTUP_INVITATION_UNAVAILABLE;
    if (f.code === "connection_exists") return "Ya tienes una conexión o una solicitud con este fondo.";
    if (f.code === "connection_state_changed") return "La conexión cambió mientras la procesábamos. Recarga la pantalla y revisa su estado.";
    if (retry) return "No pudimos procesar la conexión ahora. Prueba de nuevo en unos segundos.";
    if (f.code === "connection_limit_reached" || f.code === "plan_expired") return "No pudimos completar la conexión ahora. Prueba de nuevo más tarde.";
    return "No pudimos procesar la conexión. Prueba de nuevo.";
  }
  if (actor === "fund") {
    if (f.code === "connection_limit_reached") return FUND_CAP_CAUSE;
    if (f.code === "plan_expired") return FUND_PLAN_EXPIRED_CAUSE;
    if (f.code === "invitation_unavailable") return "La invitación ya no está vigente. Envíala nuevamente.";
    if (f.code === "connection_exists") return "Ya existe una conexión o una solicitud con esta startup.";
    if (f.code === "connection_state_changed") return "La conexión cambió mientras se procesaba. Recarga la pantalla y revisa su estado.";
    if (retry) return "El servicio no está disponible por un momento. Inténtalo nuevamente en unos segundos.";
    return "No pudimos procesar la conexión. Inténtalo nuevamente.";
  }
  // admin
  if (f.code === "connection_limit_reached") return ADMIN_DETAIL[f.detail ?? ""] ?? "El fondo no tiene lugares disponibles.";
  if (f.code === "plan_expired") return "El plan del fondo está vencido: no puede conectar nuevas startups hasta renovarlo.";
  if (f.code === "invitation_unavailable") return "La invitación venció o ya no está disponible.";
  if (f.code === "connection_exists") return "Ya existe una conexión o una solicitud entre esta startup y este fondo.";
  if (f.code === "connection_state_changed") return "La conexión cambió mientras la procesábamos. Recarga la pantalla y revisa su estado.";
  if (retry) return "El servicio no está disponible por un momento. Prueba de nuevo en unos segundos.";
  if (f.status === 403) return "Solo un admin puede hacer esto.";
  return "No pudimos procesar la conexión. Prueba de nuevo.";
}
