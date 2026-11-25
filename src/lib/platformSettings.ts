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

/**
 * Dólares escritos por una persona ("50", "50,25", "0.015") a unidades enteras del contrato (centavos o micro-USD), sin pasar por coma flotante.
 * null si el texto está vacío; NaN si no es un número con hasta `decimals` decimales o queda fuera de [low, high] (en unidades enteras).
 */
export function usdToUnits(text: string, decimals: number, [low, high]: [number, number]): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(t);
  if (!m || (m[2]?.length ?? 0) > decimals) return Number.NaN;
  const units = Number(m[1] + (m[2] ?? "").padEnd(decimals, "0"));
  return units < low || units > high ? Number.NaN : units;
}

export const usdToCents = (text: string) => usdToUnits(text, 2, AI_CAP_RANGE);
export const usdToMicro = (text: string) => usdToUnits(text, 6, AI_COST_RANGE);

const nf = (min: number, max: number) => new Intl.NumberFormat("es-AR", { minimumFractionDigits: min, maximumFractionDigits: max });
/** 5000 centavos -> "US$ 50,00". */
export const formatUsdFromCents = (cents: number) => `US$ ${nf(2, 2).format(cents / 100)}`;
/** 15000 micro-USD -> "US$ 0,015". */
export const formatUsdFromMicro = (micro: number) => `US$ ${nf(2, 6).format(micro / 1_000_000)}`;
/** Texto editable (sin formato de miles) para precargar el formulario. */
export const centsToUsdInput = (cents: number) => String(cents / 100);
export const microToUsdInput = (micro: number) => String(micro / 1_000_000);

/** El formulario trabaja en dólares; el contrato sigue en centavos (`monthly_cap_usd_cents`) y micro-USD (`usd_per_credit_micro`). */
export function buildAiGlobalPayload(form: { enforce: "on" | "off" | ""; cap: string; cost: string }, reason: string): Record<string, unknown> | { error: string } {
  if (form.enforce === "") return { error: "Elige si el tope global queda encendido o apagado." };
  const cap = usdToCents(form.cap);
  const cost = usdToMicro(form.cost);
  if (Number.isNaN(cap)) return { error: "Tope mensual: escribe un monto en dólares entre 0 y 1.000.000, con hasta 2 decimales." };
  if (Number.isNaN(cost)) return { error: "Costo por crédito: escribe un monto en dólares entre 0,000001 y 100, con hasta 6 decimales." };
  const payload: Record<string, unknown> = { action: "set_ai_global", enforce: form.enforce === "on", reason };
  if (cap !== null) payload.monthly_cap_usd_cents = cap;
  if (cost !== null) payload.usd_per_credit_micro = cost;
  return payload;
}

export function isPayloadError(p: Record<string, unknown> | { error: string }): p is { error: string } {
  return typeof (p as { error?: unknown }).error === "string" && !("action" in p);
}
