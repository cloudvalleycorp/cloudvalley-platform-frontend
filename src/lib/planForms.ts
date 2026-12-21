import { MAX_AI_CREDITS, REASON_MAX, REASON_MIN, isValidReason, todayIso, type PlanPayer, type PlanSource, type PlanTier } from "@/lib/plans";

// Formularios de fuentes de plan del admin. Solo arman y validan lo que el contrato de `manage-plans` acepta:
// plan, payer_type (nunca "fund": 400 fund_payer_not_allowed), valid_until | no_expiry, review_at, reason (y status al suspender o reactivar).

export type SourceFormState = {
  plan: PlanTier;
  payer: PlanPayer;
  fundId: string;
  /** "date" = vence el día elegido (inclusive); "none" = sin vencimiento, confirmado a propósito; "" = sin elegir. */
  validity: "date" | "none" | "";
  validUntil: string;
  reviewAt: string;
  reason: string;
};

export type SourceFormErrors = Partial<Record<"payer" | "validUntil" | "reviewAt" | "reason", string>>;

export function emptySourceForm(): SourceFormState {
  return { plan: "basic", payer: "none", fundId: "", validity: "", validUntil: "", reviewAt: "", reason: "" };
}

export function sourceToForm(s: PlanSource): SourceFormState {
  return {
    plan: s.plan,
    payer: s.payer_type,
    fundId: s.payer_fund_id ?? "",
    validity: s.valid_until ? "date" : "none",
    validUntil: s.valid_until ?? "",
    reviewAt: s.review_at ?? "",
    reason: "",
  };
}

export const REASON_HELP = `Entre ${REASON_MIN} y ${REASON_MAX} caracteres. Queda guardado en el historial del plan.`;

/**
 * Valida el formulario. `original` es la fuente que se edita (null al conceder): en una edición la fecha de vigencia
 * solo se exige a futuro si el admin la cambió, igual que el servidor.
 */
export function validateSourceForm(form: SourceFormState, original: PlanSource | null, today = todayIso()): SourceFormErrors {
  const errors: SourceFormErrors = {};
  if (form.plan === "premium" && form.payer === "none") errors.payer = "Premium necesita un pagador: la startup, un fondo o acceso liberado.";
  // Un fondo ya no paga el plan de una startup: solo se tolera editar una fuente heredada sin cambiar su pagador.
  if (form.payer === "fund" && (!original || original.payer_type !== "fund")) errors.payer = "Un fondo ya no puede pagar el plan de una startup. Elige a la startup o un acceso liberado.";
  if (form.validity === "date") {
    if (!form.validUntil) errors.validUntil = "Elige la fecha de vigencia.";
    else if (form.validUntil < today && (!original || original.valid_until !== form.validUntil)) errors.validUntil = "La vigencia no puede estar en el pasado.";
  } else if (form.plan === "premium" && form.validity !== "none") {
    errors.validUntil = "Premium necesita una vigencia o que confirmes que no vence.";
  }
  if (form.payer === "granted" && !form.reviewAt) errors.reviewAt = "Un acceso liberado necesita una fecha de revisión.";
  if (!isValidReason(form.reason)) errors.reason = `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.`;
  return errors;
}

/** Cuerpo de `grant_source`. `requestId` hace idempotente el reintento (mismo id = misma fuente). */
export function buildGrantPayload(companyId: string, form: SourceFormState, requestId: string): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    action: "grant_source",
    company_id: companyId,
    plan: form.plan,
    payer_type: form.payer,
    reason: form.reason.trim(),
    request_id: requestId,
  };
  if (form.validity === "date") payload.valid_until = form.validUntil;
  else if (form.validity === "none") payload.no_expiry = true;
  if (form.reviewAt) payload.review_at = form.reviewAt;
  return payload;
}

/**
 * Campo opcional `plan` del alta de empresa (manage-companies POST). Sin él, la empresa nace Basic. Premium exige pagador,
 * vigencia (fecha o "sin vencimiento" confirmado) y motivo: sin eso el servidor responde 400 y NO crea la empresa.
 */
export function buildCompanyPlanField(form: SourceFormState): Record<string, unknown> {
  const plan: Record<string, unknown> = { plan: form.plan, payer_type: form.payer, reason: form.reason.trim() };
  if (form.validity === "date") plan.valid_until = form.validUntil;
  else if (form.validity === "none") plan.no_expiry = true;
  if (form.reviewAt) plan.review_at = form.reviewAt;
  return plan;
}

/** Cuerpo de `update_source`: solo viajan los campos que el admin cambió, más el motivo. */
export function buildUpdatePayload(companyId: string, original: PlanSource, form: SourceFormState): Record<string, unknown> {
  const payload: Record<string, unknown> = { action: "update_source", company_id: companyId, source_id: original.source_id, reason: form.reason.trim() };
  if (form.plan !== original.plan) payload.plan = form.plan;
  if (form.payer !== original.payer_type) payload.payer_type = form.payer;
  if (form.validity === "date") {
    if (form.validUntil !== (original.valid_until ?? "")) payload.valid_until = form.validUntil;
  } else if (form.validity === "none" && original.valid_until) {
    payload.no_expiry = true;
  }
  if (form.reviewAt && form.reviewAt !== (original.review_at ?? "")) payload.review_at = form.reviewAt;
  return payload;
}

/** ¿Hay algo para guardar además del motivo? */
export function hasSourceChanges(payload: Record<string, unknown>): boolean {
  return Object.keys(payload).some((k) => !["action", "company_id", "source_id", "reason", "request_id"].includes(k));
}

export function buildSourceStatusPayload(companyId: string, sourceId: string, status: "active" | "suspended", reason: string): Record<string, unknown> {
  return { action: "update_source", company_id: companyId, source_id: sourceId, status, reason: reason.trim() };
}

// ---------------------------------------------------------------------------
// Plan del fondo
// ---------------------------------------------------------------------------

/** Entero 0..1.000.000 o null si el campo está vacío ("sin definir", no 0). NaN si no es un entero válido. */
export function parseCredits(text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return Number.NaN;
  const n = Number(t);
  return n > MAX_AI_CREDITS ? Number.NaN : n;
}
export const CREDITS_RANGE_MESSAGE = `El tope es un número entero entre 0 y ${MAX_AI_CREDITS.toLocaleString("es-AR")}.`;

export type FundPlanFormState = {
  /** Texto del campo. Vacío = "sin definir", nunca 0. */
  cap: string;
  /** Ya no se manda: el fondo no tiene plan Basic o Premium (el Premium es de cada startup, por seat). Se acepta por compatibilidad. */
  plan?: PlanTier;
  /** Seats disponibles Premium. Vacío = no se toca (o 0 al crear). */
  seatQuota?: string;
  /** Vacío = sin vencimiento. */
  validUntil: string;
  reason: string;
};

export type FundPlanFormErrors = Partial<Record<"cap" | "seatQuota" | "validUntil" | "reason", string>>;

export const MAX_SEAT_QUOTA = 1000;

/** Entero 0..1000 o null si el campo está vacío. Devuelve NaN si no es un entero válido. */
export function parseSeatQuota(text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return Number.NaN;
  const n = Number(t);
  return n > MAX_SEAT_QUOTA ? Number.NaN : n;
}

/** Entero 0..10000 o null si el campo está vacío. Devuelve NaN si no es un entero válido. */
export function parseCap(text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return Number.NaN;
  return Number(t);
}

export function validateFundPlanForm(form: FundPlanFormState, opts: { creating: boolean; originalUntil: string | null }, today = todayIso()): FundPlanFormErrors {
  const errors: FundPlanFormErrors = {};
  const cap = parseCap(form.cap);
  if (cap === null) {
    if (opts.creating) errors.cap = "El fondo todavía no tiene tope. Carga un número (puede ser 0).";
  } else if (Number.isNaN(cap) || cap < 0 || cap > 10000) {
    errors.cap = "El tope es un número entero entre 0 y 10000.";
  }
  const quota = parseSeatQuota(form.seatQuota ?? "");
  if (quota !== null && Number.isNaN(quota)) errors.seatQuota = `La cobertura Premium disponible es un número entero entre 0 y ${MAX_SEAT_QUOTA}.`;
  if (form.validUntil && form.validUntil < today && form.validUntil !== opts.originalUntil) errors.validUntil = "La vigencia no puede estar en el pasado.";
  if (!isValidReason(form.reason)) errors.reason = `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.`;
  return errors;
}

/** Cuerpo de `set_fund_plan`. El tope vacío no se manda (no se convierte en 0); sin contadores ni `plan` (el fondo no tiene plan Basic o Premium). */
export function buildFundPlanPayload(fundId: string, form: FundPlanFormState, original: { cap: number | null; until: string | null; seatQuota?: number | null; plan?: PlanTier | null } | null): Record<string, unknown> {
  const payload: Record<string, unknown> = { action: "set_fund_plan", fund_id: fundId, reason: form.reason.trim() };
  const cap = parseCap(form.cap);
  if (cap !== null && !Number.isNaN(cap) && (!original || original.cap !== cap)) payload.connection_cap = cap;
  const quota = parseSeatQuota(form.seatQuota ?? "");
  if (quota !== null && !Number.isNaN(quota) && (!original || (original.seatQuota ?? null) !== quota)) payload.seat_quota = quota;
  const until = form.validUntil || null;
  if (!original || original.until !== until) payload.plan_valid_until = until;
  return payload;
}

// ---------------------------------------------------------------------------
// Tope mensual de IA: definición de plan y excepción por empresa (D99)
// ---------------------------------------------------------------------------

export function validateCreditsAndReason(credits: string, reason: string): { credits?: string; reason?: string } {
  const errors: { credits?: string; reason?: string } = {};
  const n = parseCredits(credits);
  if (n === null) errors.credits = "Ingresa el tope mensual como un número entero (puede ser 0).";
  else if (Number.isNaN(n)) errors.credits = CREDITS_RANGE_MESSAGE;
  if (!isValidReason(reason)) errors.reason = `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.`;
  return errors;
}

export function buildPlanDefinitionPayload(plan: PlanTier, credits: number, reason: string): Record<string, unknown> {
  return { action: "set_plan_definition", definition: plan, ai_credits_monthly: credits, reason: reason.trim() };
}

export type OverrideFormState = { credits: string; mode: "valid_until" | "review_at"; date: string; reason: string };

export function validateOverrideForm(form: OverrideFormState, today = todayIso()): { credits?: string; date?: string; reason?: string } {
  const errors: { credits?: string; date?: string; reason?: string } = validateCreditsAndReason(form.credits, form.reason);
  if (!form.date) errors.date = "Elija una fecha de vigencia o de revisión.";
  else if (form.mode === "valid_until" && form.date < today) errors.date = "La vigencia no puede estar en el pasado.";
  return errors;
}

/** Fija la excepción de la empresa. Exige `valid_until` o `review_at` (nunca las dos). */
export function buildSetOverridePayload(companyId: string, form: OverrideFormState): Record<string, unknown> {
  return {
    action: "set_credit_override",
    company_id: companyId,
    ai_credits_monthly: parseCredits(form.credits),
    [form.mode]: form.date,
    reason: form.reason.trim(),
  };
}

/** Quita la excepción: solo `ai_credits_monthly: null` y el motivo. */
export function buildRemoveOverridePayload(companyId: string, reason: string): Record<string, unknown> {
  return { action: "set_credit_override", company_id: companyId, ai_credits_monthly: null, reason: reason.trim() };
}

// ---------------------------------------------------------------------------
// Invitación de startups por el fondo (spec mvp-invitacion-fondo 3.8)
// ---------------------------------------------------------------------------

export const REASON_RANGE_MESSAGE = `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.`;

/** Entero positivo (sin signo ni decimales) o NaN. Vacío = NaN: aquí ningún campo puede quedar sin valor. */
export function parseWholeNumber(text: string): number {
  const t = text.trim();
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

export type InviteSwitchFormState = { enabled: boolean; dailyMax: string; reason: string };

export function validateInviteSwitchForm(form: InviteSwitchFormState): Partial<Record<"dailyMax" | "reason", string>> {
  const errors: Partial<Record<"dailyMax" | "reason", string>> = {};
  const n = parseWholeNumber(form.dailyMax);
  if (Number.isNaN(n) || n < 1) errors.dailyMax = "El tope diario es un número entero de 1 en adelante.";
  if (!isValidReason(form.reason)) errors.reason = REASON_RANGE_MESSAGE;
  return errors;
}

/** Cuerpo de `set_fund_plan` solo con el interruptor y el tope diario que cambiaron, más el motivo. */
export function buildInviteSwitchPayload(fundId: string, form: InviteSwitchFormState, original: { enabled: boolean; dailyMax: number | null }): Record<string, unknown> {
  const payload: Record<string, unknown> = { action: "set_fund_plan", fund_id: fundId, reason: form.reason.trim() };
  if (form.enabled !== original.enabled) payload.invitations_enabled = form.enabled;
  const n = parseWholeNumber(form.dailyMax);
  if (!Number.isNaN(n) && n !== original.dailyMax) payload.invite_daily_max = n;
  return payload;
}

export type InvitationSettingsForm = { enabled: "" | "on" | "off"; fundDailyMax: string; recipientWeeklyMax: string; resendCooldown: string; reason: string };
export type InvitationSettingsErrors = Partial<Record<"enabled" | "fundDailyMax" | "recipientWeeklyMax" | "resendCooldown" | "reason", string>>;

const inRange = (text: string, min: number, max: number) => {
  const n = parseWholeNumber(text);
  return !Number.isNaN(n) && n >= min && n <= max;
};

export function validateInvitationSettings(form: InvitationSettingsForm): InvitationSettingsErrors {
  const errors: InvitationSettingsErrors = {};
  if (form.enabled === "") errors.enabled = "Elige si las invitaciones quedan activadas o apagadas.";
  if (!inRange(form.fundDailyMax, 1, 200)) errors.fundDailyMax = "Escribe un número entero entre 1 y 200.";
  if (!inRange(form.recipientWeeklyMax, 1, 50)) errors.recipientWeeklyMax = "Escribe un número entero entre 1 y 50.";
  if (!inRange(form.resendCooldown, 60, 86400)) errors.resendCooldown = "Escribe una cantidad de segundos entera entre 60 y 86400.";
  if (!isValidReason(form.reason)) errors.reason = REASON_RANGE_MESSAGE;
  return errors;
}

export function buildInvitationSettingsPayload(form: InvitationSettingsForm): Record<string, unknown> {
  return {
    action: "set_invitation_settings",
    enabled: form.enabled === "on",
    fund_daily_max: parseWholeNumber(form.fundDailyMax),
    recipient_weekly_max: parseWholeNumber(form.recipientWeeklyMax),
    resend_cooldown_seconds: parseWholeNumber(form.resendCooldown),
    reason: form.reason.trim(),
  };
}

/** D191: definición única del tope de IA de todos los fondos. Al bajar, el servidor pide `confirm_affected_funds` (409) y se reintenta con ese número. */
export function buildFundAiCreditsPayload(credits: number, reason: string, confirmAffectedFunds?: number): Record<string, unknown> {
  const payload: Record<string, unknown> = { action: "set_fund_ai_credits", ai_credits_monthly: credits, reason: reason.trim() };
  if (confirmAffectedFunds !== undefined) payload.confirm_affected_funds = confirmAffectedFunds;
  return payload;
}

/** Cupo de IA de una startup cubierta por un fondo: se guarda en la definición del plan Premium. */
export function buildCoveredCreditsPayload(credits: number, reason: string): Record<string, unknown> {
  return { action: "set_plan_definition", definition: "premium", ai_credits_monthly_fund_covered: credits, reason: reason.trim() };
}
