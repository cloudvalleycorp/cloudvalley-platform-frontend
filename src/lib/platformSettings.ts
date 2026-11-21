// Ajustes globales del admin en `manage-plans`: período mínimo del seat, válvula de startups y tope global de IA.
// Rangos tomados de `shared/seats.py` (MIN_MONTHS_RANGE) y `shared/plan_admin.py` (PILOT_RANGES, AI_GLOBAL_RANGES). El servidor igual valida.

export type SeatSettings = { min_months: number | null; configured: boolean; valid?: boolean };
export type PilotSettings = { max_fund_connection_cap_total: number; max_link_uses: number; configured: boolean; current_total: number | null };
export type AiGlobalSettings = {
  enforce: boolean;
  monthly_cap_usd_cents: number | null;
  usd_per_credit_micro: number | null;
  configured: boolean;
  /** false mientras el consumo de IA no lea este tope: el dato se guarda pero no corta nada. */
  effective: boolean;
};

export const MIN_MONTHS_RANGE: [number, number] = [1, 12];
export const PILOT_TOTAL_RANGE: [number, number] = [0, 1_000_000];
export const LINK_USES_RANGE: [number, number] = [1, 10_000];
export const AI_CAP_RANGE: [number, number] = [0, 100_000_000];
export const AI_COST_RANGE: [number, number] = [1, 100_000_000];

/** Entero en el rango, null si el texto está vacío, NaN si no es un entero válido o está fuera de rango. */
export function parseIntInRange(text: string, [low, high]: [number, number]): number | null {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return Number.NaN;
  const n = Number(t);
  return n < low || n > high ? Number.NaN : n;
}

export function rangeMessage([low, high]: [number, number]): string {
  return `Escribe un número entero entre ${low.toLocaleString("es-AR")} y ${high.toLocaleString("es-AR")}.`;
}

export function buildSeatSettingsPayload(minMonths: string, reason: string): Record<string, unknown> | { error: string } {
  const n = parseIntInRange(minMonths, MIN_MONTHS_RANGE);
  if (n === null || Number.isNaN(n)) return { error: `El período mínimo es de ${MIN_MONTHS_RANGE[0]} a ${MIN_MONTHS_RANGE[1]} meses.` };
  return { action: "set_seat_settings", min_months: n, reason };
}

export function buildPilotPayload(form: { total: string; linkUses: string }, reason: string): Record<string, unknown> | { error: string } {
  const total = parseIntInRange(form.total, PILOT_TOTAL_RANGE);
  const uses = parseIntInRange(form.linkUses, LINK_USES_RANGE);
  if (Number.isNaN(total)) return { error: `Tope total de startups: ${rangeMessage(PILOT_TOTAL_RANGE)}` };
  if (Number.isNaN(uses)) return { error: `Techo de usos por enlace: ${rangeMessage(LINK_USES_RANGE)}` };
  if (total === null && uses === null) return { error: "Escribe al menos uno de los dos valores." };
  const payload: Record<string, unknown> = { action: "set_pilot_settings", reason };
  if (total !== null) payload.max_fund_connection_cap_total = total;
  if (uses !== null) payload.max_link_uses = uses;
  return payload;
}

export function buildAiGlobalPayload(form: { enforce: "on" | "off" | ""; cap: string; cost: string }, reason: string): Record<string, unknown> | { error: string } {
  if (form.enforce === "") return { error: "Elige si el tope global queda encendido o apagado." };
  const cap = parseIntInRange(form.cap, AI_CAP_RANGE);
  const cost = parseIntInRange(form.cost, AI_COST_RANGE);
  if (Number.isNaN(cap)) return { error: `Tope mensual: ${rangeMessage(AI_CAP_RANGE)}` };
  if (Number.isNaN(cost)) return { error: `Costo por crédito: ${rangeMessage(AI_COST_RANGE)}` };
  const payload: Record<string, unknown> = { action: "set_ai_global", enforce: form.enforce === "on", reason };
  if (cap !== null) payload.monthly_cap_usd_cents = cap;
  if (cost !== null) payload.usd_per_credit_micro = cost;
  return payload;
}

export function isPayloadError(p: Record<string, unknown> | { error: string }): p is { error: string } {
  return typeof (p as { error?: unknown }).error === "string" && !("action" in p);
}
