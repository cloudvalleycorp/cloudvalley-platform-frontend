import { useQuery } from "@tanstack/react-query";
import { API_BASE_URL } from "@/lib/apiConfig";
import { HttpError, retryUnlessClientError } from "@/lib/loadError";

// Modelo comercial, etapa 1 (D89 a D95). Contrato del backend: `task-etapa1-backend-report.md`.
// El plan se lee del servidor; ninguna pantalla lo deduce ni lo guarda por su cuenta.

export const GET_PLAN_URL = `${API_BASE_URL}/get-plan`;
export const MANAGE_PLANS_URL = `${API_BASE_URL}/manage-plans`;

/** Dirección del equipo (D93.4). Constante del frontend, sin variable de entorno. */
export const PLAN_CONTACT_EMAIL = "team@cloudvalley.vc";
/** Nombre visible de la pantalla /admin/plans (menú, título y textos que la nombran). Solo es el rótulo: la lógica no lo compara. */
export const PLATFORM_SETTINGS_NAME = "Ajustes de la plataforma";

export type PlanTier = "basic" | "premium";
export type PlanPayer = "none" | "startup" | "fund" | "granted";
export type PlanState = "active" | "expiring" | "expired" | "check_failed";

/** Respuesta de `get-plan` para una startup (dueño o miembro). */
export type MyPlan = {
  tier: PlanTier | null;
  sheets_ai: boolean;
  payer: PlanPayer | null;
  payer_fund_name: string | null;
  valid_until: string | null;
  state: PlanState;
  can_manage: boolean;
  // Aditivos de la compuerta de solo lectura (spec 6.7). HANDOFF: `entitlements.public_view` del backend todavía no los publica;
  // mientras falten, el frontend no los deduce: `access` ausente significa "no se sabe" y el 403 plan_read_only es la señal real.
  access?: "active" | "read_only";
  read_only_reason?: "plan_expired" | "no_plan" | null;
  basic_via_connection?: boolean;
};

export type FundPlanState = PlanState | "not_configured";

/** Respuesta de `get-plan` para un fondo (dueño o miembro). Nunca trae datos de startups. */
export type MyFundPlan = {
  plan: PlanTier | null;
  plan_valid_until: string | null;
  state: FundPlanState;
  connection_cap: number | null;
  connected_count: number | null;
  reserved_invites_count: number | null;
  occupied: number | null;
  available: number | null;
  can_manage: boolean;
  // Invitación de startups (spec 3.7). Solo los recibe el dueño; opcionales para no romper respuestas anteriores.
  invitations_enabled?: boolean;
  pending_invitations_count?: number;
  pending_invitations_truncated?: boolean;
};

// D99: uso del mes de IA de la propia cuenta. Quien no es dueño recibe solo `state` y `renews_at`.
export type MyAiCredits = {
  state: "ok" | "exhausted" | "not_configured" | "check_failed" | "exempt" | "unavailable";
  used?: number | null;
  limit?: number | null;
  remaining?: number | null;
  renews_at?: string | null;
};

// Almacenamiento de la propia startup (aditivo en `get-plan` para role=user; contrato: `shared/storage_limits.py` `company_view`).
// Un límite null significa "sin límite". El fondo no recibe el uso de la startup.
export type StorageLimits = {
  storage_bytes_max: number | null;
  documents_max?: number | null;
  file_size_max_bytes?: number | null;
  workbooks_max?: number | null;
};
export type StorageUsage = { bytes: number; documents?: number; workbooks?: number };

export type GetPlanResponse = {
  plan?: MyPlan;
  fund_plan?: MyFundPlan;
  ai_credits?: MyAiCredits;
  limits?: StorageLimits | null;
  usage?: StorageUsage | null;
  near_limit?: boolean;
  storage_state?: "ok" | "check_failed";
};

export async function fetchMyPlan(): Promise<GetPlanResponse> {
  const res = await fetch(GET_PLAN_URL, { credentials: "include" });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as GetPlanResponse;
}

/** Plan de la startup (o del fondo) de la sesión. Solo se pide cuando el rol corresponde. */
export function useMyPlanQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["my-plan"],
    queryFn: fetchMyPlan,
    enabled,
    staleTime: 30_000,
    retry: retryUnlessClientError,
  });
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-10-03" -> "3 de octubre de 2026". Se arma con las partes de la fecha: no depende del huso del navegador. */
export function formatPlanDate(iso: string | null | undefined): string | null {
  const m = typeof iso === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!m) return null;
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return null;
  return `${Number(m[3])} de ${month} de ${m[1]}`;
}

export function planContactMailto(subject: string): string {
  return `mailto:${PLAN_CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

/** Un nombre editable por terceros nunca debe llevar saltos de línea ni caracteres de control al asunto del correo. */
function cleanSubjectText(text: string): string {
  const cleaned = text
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(cleaned).slice(0, 120).join("").trim();
}

export function startupPlanSubject(companyName: string | null | undefined): string {
  return `Tu plan: ${cleanSubjectText(companyName ?? "") || "mi startup"}`;
}

/** Asunto del pedido de conexión con Claude: dice de qué startup o fondo viene. */
export function claudeConnectSubject(orgName: string | null | undefined): string {
  const name = cleanSubjectText(orgName ?? "");
  return name ? `Conectar con Claude: ${name}` : "Conectar con Claude";
}

/** Asunto de la consulta sobre Premium, con el mismo saneado que el resto de los asuntos. */
export function premiumInterestSubject(companyName: string | null | undefined): string {
  return `Consulta sobre Premium: ${cleanSubjectText(companyName ?? "") || "mi startup"}`;
}

// ---------------------------------------------------------------------------
// Panel del admin (`manage-plans`, solo admin)
// ---------------------------------------------------------------------------

export const MAX_AI_CREDITS = 1_000_000;

export type PlanDefinition = {
  display_name: string | null;
  features: string[];
  configured: boolean;
  ai_credits_monthly: number | null;
  /** Solo en Premium: cupo de IA de una startup cubierta por un fondo (spec 3.8). null o ausente = sin definir. */
  ai_credits_monthly_fund_covered?: number | null;
};

export async function fetchPlanDefinitions(): Promise<Record<"basic" | "premium", PlanDefinition>> {
  const data = await getManagePlans({ entity: "definitions" });
  const defs = (data.definitions ?? {}) as Record<string, PlanDefinition>;
  return { basic: defs.basic, premium: defs.premium };
}

/** D191: definición única del tope mensual de IA de TODOS los fondos (`manage-plans?entity=fund_ai_credits`). */
export type FundAiCreditsDefinition = {
  ai_credits_monthly: number | null;
  configured: boolean;
  updated_at: string | null;
  updated_by: string | null;
};

export async function fetchFundAiCredits(): Promise<FundAiCreditsDefinition> {
  const data = await getManagePlans({ entity: "fund_ai_credits" });
  const d = (data.fund_ai_credits ?? {}) as Partial<FundAiCreditsDefinition>;
  const value = typeof d.ai_credits_monthly === "number" ? d.ai_credits_monthly : null;
  return { ai_credits_monthly: value, configured: value !== null && d.configured !== false, updated_at: d.updated_at ?? null, updated_by: d.updated_by ?? null };
}

export const REASON_MIN = 10;
export const REASON_MAX = 500;
export const MAX_CONNECTION_CAP = 10000;

export type SourceStatus = "active" | "suspended";

export type PlanSource = {
  source_id: string;
  plan: PlanTier;
  payer_type: PlanPayer;
  payer_fund_id: string | null;
  valid_until: string | null;
  review_at: string | null;
  status: SourceStatus;
  reason: string | null;
  created_by: string | null;
  created_at: string | null;
};

export type EffectivePlan = {
  tier: PlanTier | null;
  state: PlanState | null;
  payer_type: PlanPayer | null;
  payer_fund_id: string | null;
  valid_until: string | null;
};

export type AdminCompanyPlan = {
  company_id: string;
  name: string;
  is_active: boolean;
  effective: EffectivePlan | null;
  sources: PlanSource[];
  missing_plan: boolean;
  /** D99 (aditivo, solo admin): excepción de tope de IA. `null` = no hay; ausente = el servidor no lo informó (versión anterior). */
  credit_override?: CreditOverrideView | null;
  /** Tope que rige hoy y de dónde sale. `value: null` = sin definir (no es 0). Ausente = el servidor no lo informó. */
  ai_credits_effective?: { value: number | null; source: "override" | "plan" | "none" };
};

export type CreditOverrideView = {
  ai_credits_monthly: number | null;
  valid_until: string | null;
  review_at: string | null;
  /** true solo si el valor es válido y la vigencia no pasó: es la que rige. */
  active: boolean;
  reason: string | null;
};

export type AdminFundPlanData = {
  /** Sin significado desde el modelo de seats: el fondo no tiene plan Basic o Premium. No se muestra ni se edita. */
  plan?: PlanTier | null;
  connection_cap: number | null;
  connected_count: number;
  reserved_invites_count: number;
  occupied: number;
  available: number;
  plan_valid_until: string | null;
  /** LEGADO (D191): el fondo ya no tiene tope propio. No se muestra ni se manda. */
  ai_credits_monthly?: number | null;
  /** D191: tope que rige al fondo, siempre de la definición única. `value: null` = sin cargar (no es 0). */
  ai_credits_effective?: { value: number | null; source: "definition" | "none" };
  // Invitación de startups por el fondo (spec 3.8). Opcionales: respuestas anteriores no los traen.
  invitations_enabled?: boolean;
  invite_daily_max?: number | null;
  // Seats Premium (aditivo, solo admin): cupo cargado, asignados y libres. Ausentes en respuestas anteriores.
  seat_quota?: number;
  seats_assigned_count?: number;
  seats_free?: number;
};

export type AdminFundPlan = {
  fund_id: string;
  name: string;
  is_active: boolean;
  fund_plan: AdminFundPlanData | null;
  missing_plan: boolean;
};

type ListPage<T> = { items: T[]; nextCursor: string | null };

export async function getManagePlans(params: Record<string, string>): Promise<Record<string, unknown>> {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${MANAGE_PLANS_URL}?${qs}`, { credentials: "include" });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as Record<string, unknown>;
}

export async function fetchCompanyPlans(opts: { companyId?: string; after?: string | null; limit?: number } = {}): Promise<ListPage<AdminCompanyPlan>> {
  const params: Record<string, string> = { entity: "companies", limit: String(opts.limit ?? 100) };
  if (opts.companyId) params.company_id = opts.companyId;
  if (opts.after) params.after = opts.after;
  const data = await getManagePlans(params);
  return {
    items: Array.isArray(data.companies) ? (data.companies as AdminCompanyPlan[]) : [],
    nextCursor: typeof data.next_cursor === "string" && data.next_cursor ? data.next_cursor : null,
  };
}

export async function fetchFundPlans(opts: { fundId?: string; after?: string | null; limit?: number } = {}): Promise<ListPage<AdminFundPlan>> {
  const params: Record<string, string> = { entity: "funds", limit: String(opts.limit ?? 100) };
  if (opts.fundId) params.fund_id = opts.fundId;
  if (opts.after) params.after = opts.after;
  const data = await getManagePlans(params);
  return {
    items: Array.isArray(data.funds) ? (data.funds as AdminFundPlan[]) : [],
    nextCursor: typeof data.next_cursor === "string" && data.next_cursor ? data.next_cursor : null,
  };
}

/** Todas las páginas (tope de seguridad de 10 páginas de 100). `truncated` avisa si quedó algo sin leer. */
export async function fetchAllCompanyPlans(): Promise<{ items: AdminCompanyPlan[]; truncated: boolean }> {
  const items: AdminCompanyPlan[] = [];
  let after: string | null = null;
  for (let i = 0; i < 10; i++) {
    const page: ListPage<AdminCompanyPlan> = await fetchCompanyPlans({ after });
    items.push(...page.items);
    if (!page.nextCursor) return { items, truncated: false };
    after = page.nextCursor;
  }
  return { items, truncated: true };
}

export async function fetchAllFundPlans(): Promise<{ items: AdminFundPlan[]; truncated: boolean }> {
  const items: AdminFundPlan[] = [];
  let after: string | null = null;
  for (let i = 0; i < 10; i++) {
    const page: ListPage<AdminFundPlan> = await fetchFundPlans({ after });
    items.push(...page.items);
    if (!page.nextCursor) return { items, truncated: false };
    after = page.nextCursor;
  }
  return { items, truncated: true };
}

// Un solo tipo (sin unión discriminada): el proyecto compila sin strictNullChecks y ahí la unión no se acota.
export type PlanWriteResult = { ok: boolean; status: number; body: Record<string, unknown>; code: string | null; message: string };

/** Mensajes en español llano para los errores del panel del admin. Los códigos son los que confirma el backend. */
const ADMIN_PLAN_ERRORS: Record<string, string> = {
  admin_is_member: "No puedes modificar el plan de una startup de la que eres miembro. Pídele a otro admin.",
  reason_required: `El motivo es obligatorio y tiene que tener entre ${REASON_MIN} y ${REASON_MAX} caracteres.`,
  unknown_fields: "El pedido trae un dato que el servidor no reconoce. Recarga la pantalla y prueba de nuevo.",
  company_not_found: "La startup ya no existe. Recarga la lista.",
  fund_not_found: "El fondo no existe o está inactivo. Recarga la lista.",
  source_not_found: "Ese plan ya no existe. Recarga la pantalla para ver el estado actual.",
  too_many_sources: "La startup llegó al máximo de planes asignados. Suspende o actualiza uno existente.",
  temporarily_unavailable: "El servicio no está disponible por un momento. Prueba de nuevo en unos segundos.",
  override_not_found: "Esta startup no tiene una excepción de tope de IA cargada.",
  covered_not_lower: "El tope de consultas de IA de las startups cubiertas tiene que ser menor que el tope mensual de IA del plan Premium propio.",
  covered_required: "Falta cargar el tope de consultas de IA de las startups cubiertas por un fondo.",
  fund_payer_not_allowed: "Un fondo ya no puede pagar el plan de una startup. Elige a la startup o un acceso liberado.",
  seat_not_found: "Esa startup no tiene cobertura Premium de ese fondo. Revisa la startup elegida.",
  fund_inactive: "El fondo está inactivo.",
  pilot_check_unavailable: "No pudimos contar los fondos afectados, así que no se puede bajar el tope ahora. Prueba de nuevo en unos minutos o súbelo.",
  fund_ai_credits_is_global: "El tope de IA de los fondos es uno solo para todos. Cámbialo en la tarjeta Consultas de IA de los fondos.",
  plan_fields_not_allowed: "Ese dato del plan solo se cambia desde el panel de planes.",
};

export function planAdminErrorMessage(status: number, body: unknown): string {
  const b = body as { code?: unknown; error?: unknown } | null | undefined;
  const code = typeof b?.code === "string" ? b.code : null;
  if (code && ADMIN_PLAN_ERRORS[code]) return ADMIN_PLAN_ERRORS[code];
  if (status === 401) return "Tu sesión venció. Ingresa de nuevo para seguir.";
  if (status === 403) return "Solo un admin puede cambiar planes.";
  if (status === 503) return ADMIN_PLAN_ERRORS.temporarily_unavailable;
  // `validation_error`: el servidor explica el motivo en `error` y es una frase en español.
  if (typeof b?.error === "string" && /\s/.test(b.error.trim())) return b.error;
  return "No pudimos guardar el cambio. Revisa los datos y prueba de nuevo.";
}

export async function postManagePlans(payload: Record<string, unknown>): Promise<PlanWriteResult> {
  try {
    const res = await fetch(MANAGE_PLANS_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return { ok: true, status: res.status, body, code: null, message: "" };
    return { ok: false, status: res.status, body, code: typeof body?.code === "string" ? body.code : null, message: planAdminErrorMessage(res.status, body) };
  } catch {
    return { ok: false, status: 0, body: {}, code: null, message: "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo." };
  }
}

export function isValidReason(reason: string): boolean {
  const n = reason.trim().length;
  return n >= REASON_MIN && n <= REASON_MAX;
}

export const PLAN_LABELS: Record<PlanTier, string> = { basic: "Basic", premium: "Premium" };
export const PAYER_LABELS: Record<PlanPayer, string> = {
  none: "Sin pagador",
  startup: "La startup",
  fund: "Un fondo",
  granted: "Acceso liberado",
};
export const PLAN_STATE_LABELS: Record<PlanState, string> = {
  active: "Vigente",
  expiring: "Por vencer",
  expired: "Vencido",
  check_failed: "Sin verificar",
};

export const PLAN_EXPIRY_ALERT_DAYS = 30;

/**
 * Días enteros hasta el último día de vigencia (inclusive), en UTC: 0 = vence hoy, negativo = ya venció, null = sin vencimiento o fecha ilegible.
 * Se calcula en el cliente a partir de `plan_valid_until` (YYYY-MM-DD); el servidor sigue siendo quien decide si el plan vale.
 */
export function daysUntilPlanEnd(iso: string | null | undefined, now = new Date()): number | null {
  const m = typeof iso === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!m) return null;
  const end = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((end - today) / 86_400_000);
}

/** "expired" si ya venció, "soon" si vence en menos de 30 días (incluido hoy), null si no hay nada que marcar. */
export function planExpiryAlert(iso: string | null | undefined, now = new Date()): "expired" | "soon" | null {
  const days = daysUntilPlanEnd(iso, now);
  if (days === null) return null;
  if (days < 0) return "expired";
  return days < PLAN_EXPIRY_ALERT_DAYS ? "soon" : null;
}

/** Lectura de un ajuste global del admin (`seat_settings`, `pilot`, `ai_global`). */
export async function fetchAdminSetting<T>(entity: "seat_settings" | "pilot" | "ai_global"): Promise<T> {
  const data = await getManagePlans({ entity });
  const value = data[entity];
  if (!value || typeof value !== "object") throw new HttpError(502); // fuera de contrato: no se inventan valores
  return value as T;
}

/** Fecha de hoy en formato YYYY-MM-DD (para el mínimo de los selectores de vigencia). */
export function todayIso(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
