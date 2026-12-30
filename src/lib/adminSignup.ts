import { HttpError } from "@/lib/loadError";
import { redirectToLogin } from "@/lib/navigation";
import { REASON_MAX, REASON_MIN, formatPlanDate, getManagePlans, postManagePlans, todayIso, type PlanWriteResult } from "@/lib/plans";

// Registro, Turnstile y enlaces del admin en `manage-plans` (solo admin). Contrato real del backend (org/manage-plans/main.py):
// GET entity=signup (ajustes por tipo, registros del día, Turnstile, fondos y startups nuevas, personas sin organización, resumen de enlaces),
// GET entity=signup_links (sin tokens), GET entity=seats&fund_id=. POST set_signup_settings, set_turnstile, verify_turnstile,
// create_signup_link, resend_signup_link, revoke_signup_link.
// Decisión del dueño (2026-11-25): Basic queda liberado y sin vencimiento. La interfaz no ofrece prueba (trial_days) ni modo de solo lectura:
// el servidor conserva esos campos dormidos y esta pantalla no los envía.

export type SignupKind = "startup" | "fund";
export const KIND_LABEL: Record<SignupKind, string> = { startup: "Startups", fund: "Fondos" };
/** Topes diarios sugeridos (editables). Son una ayuda del formulario, no un valor del servidor. */
export const SUGGESTED_DAILY_CAP: Record<SignupKind, number> = { startup: 50, fund: 5 };
export const DAILY_CAP_RANGE: [number, number] = [0, 10_000];
export const DAILY_CAP_HELP: Record<SignupKind, string> = {
  startup: "Cubre varias startups que se sumen el mismo día. El canje de invitaciones y de enlaces del fondo no cuenta.",
  fund: "Cubre varios fondos que se registren el mismo día. El canje de invitaciones y de enlaces del fondo no cuenta.",
};

export type SignupKindSettings = { open: boolean; daily_cap: number; configured: boolean; registered_today: number };
export type TurnstileState = {
  site_key: string | null;
  verified: boolean;
  verified_at: string | null;
  /** Interruptores de la verificación (set_turnstile_flags). Ausentes en un backend anterior: se leen como apagados. */
  login_enabled?: boolean;
  accept_invite_enabled?: boolean;
};

export type TurnstileFlag = "login_enabled" | "accept_invite_enabled";
export const TURNSTILE_FLAG_LABEL: Record<TurnstileFlag, string> = {
  login_enabled: "Verificación en el login",
  accept_invite_enabled: "Verificación al aceptar invitaciones",
};
export const TURNSTILE_FLAG_ON_WARNING: Record<TurnstileFlag, string> = {
  login_enabled:
    "Antes de encenderla, confirma que el frontend con el widget ya está desplegado y que la clave del sitio está verificada. Si no, nadie podrá pedir su enlace de acceso.",
  accept_invite_enabled: "Antes de encenderla, confirma que el frontend con el widget ya está desplegado. Si no, nadie podrá canjear un código de invitación.",
};
export const TURNSTILE_FLAG_NEEDS_VERIFICATION = "Para encenderla, primero verifica Turnstile con la clave vigente. Apagarla siempre se puede.";
export const TURNSTILE_FLAG_NOT_VERIFIED_ERROR = "Para activar Turnstile hay que verificarlo antes con la clave vigente.";
export type NewFund = { fund_id: string; name: string | null; signup_origin: string | null; created_at: string | null; missing_plan: boolean };
export type NewCompany = { company_id: string; name: string | null; signup_origin: string | null; created_at: string | null };
export type PersonWithoutOrg = { email: string | null; kind: string | null; via: string | null; created_at: string | null };
export type SignupOverview = {
  signup: Record<SignupKind, SignupKindSettings>;
  turnstile: TurnstileState;
  plan_link_redemptions_today: number;
  new_funds: NewFund[];
  new_companies: NewCompany[];
  people_without_organization: PersonWithoutOrg[];
  links_summary: Record<string, number>;
  overview_error?: boolean;
};

export async function fetchSignupOverview(): Promise<SignupOverview> {
  const data = (await getManagePlans({ entity: "signup" })) as Partial<SignupOverview>;
  // Fuera de contrato: no se inventan ajustes. Un registro sin sus dos tipos no se puede mostrar.
  if (!data.signup?.startup || !data.signup?.fund || !data.turnstile) throw new HttpError(502);
  return {
    signup: data.signup,
    turnstile: data.turnstile,
    plan_link_redemptions_today: data.plan_link_redemptions_today ?? 0,
    new_funds: data.new_funds ?? [],
    new_companies: data.new_companies ?? [],
    people_without_organization: data.people_without_organization ?? [],
    links_summary: data.links_summary ?? {},
    overview_error: data.overview_error,
  };
}

export type AdminLinkStatus = "active" | "reserved" | "consumed" | "expired" | "revoked" | "exhausted";
export type PlanGrantView = {
  plan?: "basic" | "premium";
  connection_cap?: number;
  seat_quota?: number;
  valid_until?: string;
  duration_months?: number;
  ai_credits?: number;
};
export type AdminLink = {
  link_id: string;
  kind: SignupKind;
  class: "fund" | "grant" | "generic";
  label: string;
  status: AdminLinkStatus | string;
  uses: number;
  max_uses: number | null;
  expires_at: string | null;
  plan_grant: PlanGrantView | null;
  bound_to_email: boolean;
  email_hint: string | null;
  send_count: number;
  created_by_role: string | null;
  attention: string | null;
  /** HANDOFF backend: el enlace público permanente (uno por tipo) todavía no existe en manage-plans. Cuando exista, se espera `public: true`. */
  public?: boolean;
  redeemed_by?: { email: string | null; company_id: string | null; fund_id: string | null; consumed: boolean; discarded?: boolean }[];
};

export async function fetchAdminLinks(): Promise<{ links: AdminLink[]; hasMore: boolean }> {
  const data = await getManagePlans({ entity: "signup_links", limit: "100" });
  if (!Array.isArray(data.links)) throw new HttpError(502);
  return { links: data.links as AdminLink[], hasMore: typeof data.next_cursor === "string" && !!data.next_cursor };
}

export type AdminSeat = { company_id: string; fund_id: string; status: string; assigned_at: string | null; min_until: string | null };
export async function fetchFundSeats(fundId: string): Promise<AdminSeat[]> {
  const data = await getManagePlans({ entity: "seats", fund_id: fundId, limit: "100" });
  if (!Array.isArray(data.seats)) throw new HttpError(502);
  return (data.seats as AdminSeat[]).filter((s) => s.status === "active");
}

// ---------------------------------------------------------------------------
// Mensajes de error del registro (códigos del servidor)
// ---------------------------------------------------------------------------

export const SIGNUP_ERRORS: Record<string, string> = {
  turnstile_not_verified: "Para abrir el registro hay que verificar Turnstile con la clave vigente.",
  daily_cap_required: "Para abrir el registro, el tope diario tiene que ser mayor que 0.",
  basic_credits_missing: "El servidor todavía pide cargar las consultas de IA de Basic para abrir el registro de startups. Cárgalas en la tarjeta del tope de IA.",
  read_only_not_enforced: "El servidor todavía exige una condición de solo lectura para abrir el registro. Todavía no se puede abrir el registro desde aquí: contacta al equipo técnico de CloudValley.",
  turnstile_test_key: "Esa es una clave de prueba de Cloudflare. Usa la clave real del sitio.",
  turnstile_site_key_missing: "Primero carga la clave del sitio de Turnstile.",
  turnstile_key_changed: "La clave del sitio cambió durante la verificación. Vuelve a verificar.",
  captcha_failed: "No pudimos verificar la resolución del widget. Vuelve a intentarlo.",
  verification_unavailable: "No pudimos completar la verificación ahora. Vuelve a intentarlo en unos minutos.",
  too_many_links: "Ya hay 20 enlaces con plan activos. Revoca uno para crear otro.",
  pilot_cap_exceeded: "La suma de topes de los fondos supera el límite total de conexiones. Sube el límite total o baja el tope del enlace.",
  daily_send_quota: "Se alcanzó la cuota diaria de envíos de enlaces por correo. Prueba mañana o copia el enlace.",
  resend_limit: "Reenviaste hace menos de un minuto o ya llegaste a 3 envíos de este enlace.",
  link_not_resendable: "Este enlace ya no se puede reenviar: tiene usos, venció o fue revocado.",
  link_not_found: "No encontramos ese enlace. Recarga la lista.",
  hmac_unavailable: "No se pudo atar el enlace al correo en este momento. Crea el enlace sin atarlo o prueba más tarde.",
  invalid_request: "Revisa los datos del enlace: vigencia, usos, plan y correo.",
  public_link_exists: "Ya hay un enlace público activo de este tipo. Revócalo o rótalo para crear otro.",
};

// ---------------------------------------------------------------------------
// Formularios
// ---------------------------------------------------------------------------

export function parseIntIn(text: string, low: number, high: number): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= low && n <= high ? n : null;
}

export function buildSignupSettingsPayload(kind: SignupKind, form: { open: "open" | "closed" | ""; dailyCap: string }, current: SignupKindSettings, reason: string): Record<string, unknown> | { error: string } {
  const payload: Record<string, unknown> = { action: "set_signup_settings", kind, reason };
  if (form.dailyCap.trim() !== "") {
    const cap = parseIntIn(form.dailyCap, ...DAILY_CAP_RANGE);
    if (cap === null) return { error: `El tope diario es un número entero entre ${DAILY_CAP_RANGE[0]} y ${DAILY_CAP_RANGE[1].toLocaleString("es-AR")}.` };
    if (cap !== current.daily_cap || !current.configured) payload.daily_cap = cap;
  }
  if (form.open !== "" && (form.open === "open") !== current.open) payload.open = form.open === "open";
  if (!("open" in payload) && !("daily_cap" in payload)) return { error: "No cambiaste nada. Cambia el estado o el tope diario." };
  return payload;
}

export const TURNSTILE_SECRET_NAME = "TURNSTILE_SECRET_KEY";

export type LinkForm = {
  kind: SignupKind;
  label: string;
  withPlan: boolean;
  ttlDays: string;
  maxUses: string;
  // plan_grant
  plan: "basic" | "premium";
  connectionCap: string;
  seatQuota: string;
  validity: "months" | "date";
  months: string;
  validUntil: string;
  aiCredits: string;
  paymentRef: string;
  // correo
  email: string;
  sendEmail: boolean;
};

export const emptyLinkForm = (kind: SignupKind = "startup"): LinkForm => ({
  kind, label: "", withPlan: false, ttlDays: "30", maxUses: "10", plan: "basic", connectionCap: "", seatQuota: "0", validity: "months", months: "12",
  validUntil: "", aiCredits: "", paymentRef: "", email: "", sendEmail: false,
});

export const LINK_TTL = { plain: { min: 1, max: 90 }, grant: { min: 1, max: 14 } } as const;
export const MAX_FUND_CAP_IN_LINK = 100;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Arma el POST de `create_signup_link`. El servidor valida igual (rol, kind y organización nunca salen de aquí). */
export function buildCreateLinkPayload(f: LinkForm, reason: string, now = new Date()): Record<string, unknown> | { error: string } {
  const range = f.withPlan ? LINK_TTL.grant : LINK_TTL.plain;
  const ttl = parseIntIn(f.ttlDays, range.min, range.max);
  if (ttl === null) return { error: `La vigencia del enlace es de ${range.min} a ${range.max} días.` };
  const uses = parseIntIn(f.maxUses, 1, 1_000_000);
  if (uses === null) return { error: "Los usos máximos son un número entero de 1 en adelante." };
  const payload: Record<string, unknown> = { action: "create_signup_link", kind: f.kind, ttl_days: ttl, max_uses: uses, reason };
  if (f.label.trim()) payload.label = f.label.trim();

  if (f.withPlan) {
    const ref = f.paymentRef.trim();
    if (ref.length < 3 || ref.length > 200) return { error: "La referencia del pago es obligatoria: entre 3 y 200 caracteres." };
    const grant: Record<string, unknown> = { reason: ref };
    if (f.validity === "months") {
      const m = parseIntIn(f.months, 1, 24);
      if (m === null) return { error: "La vigencia del plan es de 1 a 24 meses." };
      grant.duration_months = m;
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.validUntil) || f.validUntil <= todayIso(now)) return { error: "La fecha de fin del plan tiene que ser futura." };
      grant.valid_until = f.validUntil;
    }
    if (f.kind === "startup") {
      grant.plan = f.plan;
      if (f.aiCredits.trim() !== "") {
        const c = parseIntIn(f.aiCredits, 0, 1_000_000);
        if (c === null) return { error: "Las consultas de IA son un número entero de 0 en adelante." };
        grant.ai_credits = c;
      }
    } else {
      const cap = parseIntIn(f.connectionCap, 1, MAX_FUND_CAP_IN_LINK);
      if (cap === null) return { error: `El tope de startups conectadas es de 1 a ${MAX_FUND_CAP_IN_LINK}.` };
      const quota = parseIntIn(f.seatQuota, 0, cap);
      if (quota === null) return { error: "La cobertura Premium disponible va de 0 hasta el tope de startups conectadas." };
      grant.connection_cap = cap;
      grant.seat_quota = quota;
    }
    payload.plan_grant = grant;
  }

  const email = f.email.trim();
  // Sin plan y sin correo el servidor lo interpreta como el enlace público: ese tiene su propio bloque.
  if (!f.withPlan && !email) return { error: "Un enlace sin plan y sin correo es el enlace público. Créalo en el bloque Enlace público, o agrega un plan o un correo." };
  if (f.sendEmail && !email) return { error: "Para enviar por correo escribe el correo de la persona." };
  if (email) {
    if (!EMAIL_RE.test(email)) return { error: "El correo no es válido." };
    payload.email = email;
    if (f.sendEmail) payload.send_email = true;
  }
  return payload;
}

export const validReasonLength = (r: string) => r.trim().length >= REASON_MIN && r.trim().length <= REASON_MAX;

export const LINK_CLASS_LABEL: Record<string, string> = { generic: "Genérico", grant: "Con plan", fund: "De un fondo (anterior)" };
export const LINK_STATUS_ADMIN: Record<string, string> = {
  active: "Activo",
  reserved: "Reservado",
  consumed: "Canjeado",
  expired: "Vencido",
  revoked: "Revocado",
  exhausted: "Sin usos disponibles",
};

export function grantSummary(g: PlanGrantView | null, kind: SignupKind): string | null {
  if (!g) return null;
  const validUntil = formatPlanDate(g.valid_until);
  const validity = validUntil
    ? `hasta el ${validUntil}`
    : g.duration_months
      ? `${g.duration_months} ${g.duration_months === 1 ? "mes" : "meses"}`
      : null;
  // Un dato que el servidor no trae se dice "sin dato"; no se imprime un signo de pregunta ni se deja una coma colgante.
  const parts: string[] = [];
  if (kind === "fund") {
    parts.push(g.connection_cap != null ? `${g.connection_cap} startups conectadas` : "tope de startups sin dato");
    parts.push(g.seat_quota != null ? `${g.seat_quota} con cobertura Premium` : "cobertura Premium sin dato");
  } else {
    parts.push(g.plan === "premium" ? "Premium" : "Basic");
  }
  if (validity) parts.push(validity);
  if (kind !== "fund" && g.ai_credits != null) parts.push(`${g.ai_credits} consultas de IA`);
  return parts.join(", ");
}

export const ORIGIN_LABEL: Record<string, string> = {
  self: "Registro propio",
  admin_link: "Enlace del admin",
  fund_link: "Enlace de un fondo",
  fund_invitation: "Invitación de un fondo",
  public_link: "Enlace público",
};

/** POST a manage-plans con los mensajes propios del registro (el servidor explica la causa de un rechazo con su código). */
export async function postSignup(payload: Record<string, unknown>): Promise<PlanWriteResult> {
  const result = await postManagePlans(payload);
  if (result.status === 401) redirectToLogin(); // sesión vencida: a /login conservando el destino, como en las demás pantallas
  if (!result.ok && result.code && SIGNUP_ERRORS[result.code]) return { ...result, message: SIGNUP_ERRORS[result.code] };
  return result;
}

// ---------------------------------------------------------------------------
// Enlace público de registro (uno solo y permanente por tipo, publicado en la landing)
// Contrato real (manage-plans, commit 08d8b4a del backend): `create_signup_link` SIN `plan_grant` y SIN `email` es el enlace público. Sin `max_uses` no
// tiene tope de usos; `ttl_days` de 1 a 365 (365 por defecto). Si ya hay uno activo del tipo responde 409 `public_link_exists`, salvo `rotate: true`,
// que en UNA sola transacción crea el nuevo y revoca el anterior. La lista marca `public: true`.
// ---------------------------------------------------------------------------
export const PUBLIC_LINK_TTL_DEFAULT = 365;
export const PUBLIC_LINK_TTL_MAX = 365;
export const isPublicLink = (l: AdminLink) => l.public === true;
export const activePublicLink = (links: AdminLink[], kind: SignupKind) => links.find((l) => isPublicLink(l) && l.kind === kind && l.status === "active") ?? null;

/** `rotate = true`: una sola llamada atómica (crea el nuevo y revoca el anterior). Nunca se arma con dos llamadas sueltas. */
export function buildPublicLinkPayload(kind: SignupKind, ttlDays: string, reason: string, rotate = false): Record<string, unknown> | { error: string } {
  const ttl = parseIntIn(ttlDays, 1, PUBLIC_LINK_TTL_MAX);
  if (ttl === null) return { error: `La vigencia es un número entero de días, de 1 a ${PUBLIC_LINK_TTL_MAX}.` };
  const payload: Record<string, unknown> = { action: "create_signup_link", kind, ttl_days: ttl, reason };
  if (rotate) payload.rotate = true;
  return payload;
}
