import { track } from "@vercel/analytics";

// D101: medición anónima del interés en Premium. El evento lleva SOLO dos propiedades de una lista cerrada:
// el estado del plan (sin ids, nombres ni correos) y desde dónde llegó la persona. Nada más se agrega acá.

export const PLAN_INTEREST_EVENT = "plan_interest_click";

export type PlanInterestOrigin = "plan_page" | "premium_notice";

const PLAN_STATES = new Set([
  "basic_active",
  "basic_expiring",
  "premium_active",
  "premium_expiring",
  "expired",
  "check_failed",
]);

/** Estado de la navegación con el que el aviso de Premium marca el origen al abrir "Tu plan" (no va a la URL). */
export const PREMIUM_NOTICE_NAV_STATE = { from: "premium_notice" } as const;

export function originFromNavState(state: unknown): PlanInterestOrigin {
  return (state as { from?: unknown } | null)?.from === "premium_notice" ? "premium_notice" : "plan_page";
}

/** Propiedades del evento por lista blanca: cualquier valor fuera de la lista se reemplaza por "other". */
export function planInterestProperties(planState: string, origin: PlanInterestOrigin): { plan_state: string; origin: PlanInterestOrigin } {
  return {
    plan_state: PLAN_STATES.has(planState) ? planState : "other",
    origin: origin === "premium_notice" ? "premium_notice" : "plan_page",
  };
}

export function trackPlanInterest(planState: string, origin: PlanInterestOrigin): void {
  try {
    track(PLAN_INTEREST_EVENT, planInterestProperties(planState, origin));
  } catch {
    // La analítica nunca bloquea el contacto con el equipo.
  }
}
