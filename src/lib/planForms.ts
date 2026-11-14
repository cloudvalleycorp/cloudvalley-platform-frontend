import { REASON_MAX, REASON_MIN, isValidReason, todayIso, type PlanPayer, type PlanSource, type PlanTier } from "@/lib/plans";

// Formularios de fuentes de plan del admin. Solo arman y validan lo que el contrato de `manage-plans` acepta:
// plan, payer_type, payer_fund_id, valid_until | no_expiry, review_at, reason (y status al suspender o reactivar).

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

export type SourceFormErrors = Partial<Record<"payer" | "fundId" | "validUntil" | "reviewAt" | "reason", string>>;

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
  if (form.payer === "fund" && !form.fundId) errors.fundId = "Elegí el fondo que paga.";
  if (form.validity === "date") {
    if (!form.validUntil) errors.validUntil = "Elegí la fecha de vigencia.";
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
  if (form.payer === "fund") payload.payer_fund_id = form.fundId;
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
  if (form.payer === "fund") plan.payer_fund_id = form.fundId;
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
  if (form.payer === "fund" && (form.payer !== original.payer_type || form.fundId !== (original.payer_fund_id ?? ""))) payload.payer_fund_id = form.fundId;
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

export type FundPlanFormState = {
  /** Texto del campo. Vacío = "sin definir", nunca 0. */
  cap: string;
  plan: PlanTier;
  /** Vacío = sin vencimiento. */
  validUntil: string;
  reason: string;
};

export type FundPlanFormErrors = Partial<Record<"cap" | "validUntil" | "reason", string>>;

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
    if (opts.creating) errors.cap = "El fondo todavía no tiene tope. Cargá un número (puede ser 0).";
  } else if (Number.isNaN(cap) || cap < 0 || cap > 10000) {
    errors.cap = "El tope es un número entero entre 0 y 10000.";
  }
  if (form.validUntil && form.validUntil < today && form.validUntil !== opts.originalUntil) errors.validUntil = "La vigencia no puede estar en el pasado.";
  if (!isValidReason(form.reason)) errors.reason = `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.`;
  return errors;
}

/** Cuerpo de `set_fund_plan`. El tope vacío no se manda (no se convierte en 0); sin contadores. */
export function buildFundPlanPayload(fundId: string, form: FundPlanFormState, original: { plan: PlanTier | null; cap: number | null; until: string | null } | null): Record<string, unknown> {
  const payload: Record<string, unknown> = { action: "set_fund_plan", fund_id: fundId, reason: form.reason.trim() };
  const cap = parseCap(form.cap);
  if (cap !== null && !Number.isNaN(cap) && (!original || original.cap !== cap)) payload.connection_cap = cap;
  if (!original || original.plan !== form.plan) payload.plan = form.plan;
  const until = form.validUntil || null;
  if (!original || original.until !== until) payload.plan_valid_until = until;
  return payload;
}
