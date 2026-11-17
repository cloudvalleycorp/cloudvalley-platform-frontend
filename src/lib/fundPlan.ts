import { FUND_CAP_CAUSE, FUND_PLAN_EXPIRED_CAUSE, FUND_PLAN_MISSING_CAUSE } from "@/lib/connections";
import { PLAN_LABELS, formatPlanDate, useMyPlanQuery, type MyFundPlan } from "@/lib/plans";

// Vista del plan del fondo (investor). Trato de tú (D104).
// Todo sale de `get-plan` (`fund_plan`); jamás trae datos de las startups.

export type FundPlanView = {
  /** "Basic" o "Premium" (decisión C, DO-3 revocado); null si el servidor no lo informa o no se reconoce. Sin precios. */
  planLabel: string | null;
  stateText: string;
  /** Por qué el fondo no puede conectar o invitar ahora; null si puede (o si no se pudo verificar). */
  cause: string | null;
  /**
   * "3 de 10 conectadas, 2 reservadas por invitaciones. Te quedan 5 cupos libres." o null si no hay números para mostrar.
   * "Reservadas" son las invitaciones a startups que ya existen; "pendientes" (solo el dueño las recibe) son las de startups nuevas y no reservan cupo.
   */
  slotsSummary: string | null;
  validity: string;
};

// Plan del fondo: el dueño y los miembros ven Basic o Premium, sin precios (decisión C; DO-3 revocado), más vigencia, cupos y uso de IA.
export function describeFundPlan(fp: MyFundPlan): FundPlanView {
  const planLabel = fp.plan === "basic" || fp.plan === "premium" ? PLAN_LABELS[fp.plan] : null;
  const until = formatPlanDate(fp.plan_valid_until);
  const hasNumbers = fp.state !== "not_configured" && fp.state !== "check_failed" && typeof fp.connection_cap === "number";
  const reserved = fp.reserved_invites_count ?? 0;
  const free = typeof fp.available === "number" ? fp.available : null;
  let slotsSummary: string | null = null;
  if (hasNumbers) {
    slotsSummary = `${fp.connected_count ?? 0} de ${fp.connection_cap} conectadas, ${reserved} reservada${reserved === 1 ? "" : "s"} por invitaciones.`;
    if (typeof fp.pending_invitations_count === "number") {
      const p = fp.pending_invitations_count;
      const plus = fp.pending_invitations_truncated ? "+" : "";
      slotsSummary += ` ${p}${plus} pendiente${p === 1 && !plus ? "" : "s"} de startups nuevas (no reservan cupo).`;
    }
    if (free !== null && free > 0) slotsSummary += free === 1 ? " Te queda 1 cupo libre." : ` Te quedan ${free} cupos libres.`;
  }

  if (fp.state === "not_configured") {
    return { planLabel, stateText: "Tu fondo todavía no tiene un plan configurado.", cause: FUND_PLAN_MISSING_CAUSE, slotsSummary: null, validity: "Sin dato" };
  }
  if (fp.state === "check_failed") {
    return { planLabel, stateText: "No pudimos verificar el plan de tu fondo. Vuelve a intentarlo en unos segundos.", cause: null, slotsSummary: null, validity: "Sin dato" };
  }
  if (fp.state === "expired") {
    return {
      planLabel,
      stateText: until ? `Tu plan venció el ${until}.` : "Tu plan venció.",
      cause: FUND_PLAN_EXPIRED_CAUSE,
      slotsSummary,
      validity: until ? `Venció el ${until}` : "Venció",
    };
  }
  const full = typeof fp.available === "number" ? fp.available <= 0 : typeof fp.connection_cap === "number" && (fp.occupied ?? 0) >= fp.connection_cap;
  const validity = until ? `Hasta el ${until}` : "Sin vencimiento";
  return {
    planLabel,
    stateText:
      fp.state === "expiring" && until
        ? `Tu plan vence el ${until}. Después no podrás conectar startups nuevas; las que ya tienes siguen conectadas y sigues viendo lo que te comparten.`
        : "Tu plan está vigente.",
    cause: full ? FUND_CAP_CAUSE : null,
    slotsSummary,
    validity,
  };
}

/**
 * Para los botones de aprobar e invitar: ¿hay cupo? Mientras carga, o si falla la lectura, no se bloquea nada (decide el servidor,
 * que igual responde 409 `connection_limit_reached`). El bloqueo del cliente es solo una ayuda para explicar la causa.
 */
export function useFundConnectGate(enabled: boolean): { cause: string | null; loading: boolean } {
  const q = useMyPlanQuery(enabled);
  const fp = q.data?.fund_plan;
  return { cause: fp ? describeFundPlan(fp).cause : null, loading: enabled && q.isLoading };
}

export type FundInviteCause = "plan_missing" | "plan_expired" | "switch_off";

/** Texto visible de cada causa que impide invitar startups nuevas. */
export const FUND_INVITE_CAUSE_TEXT: Record<FundInviteCause, string> = {
  plan_missing: FUND_PLAN_MISSING_CAUSE,
  plan_expired: "El plan de tu fondo venció, así que no puedes enviar invitaciones nuevas. Para renovarlo, escríbenos.",
  switch_off: "Esta función aún no está activa para tu fondo. Escribe a team@cloudvalley.vc.",
};

/**
 * Gate para invitar startups NUEVAS por correo. Bloquea solo por plan faltante o vencido o por el interruptor apagado; el cupo lleno
 * no bloquea (invitar a una startup nueva no reserva cupo: se ocupa al aceptar) y se avisa aparte. Igual que `useFundConnectGate`,
 * si no se pudo leer el plan no se bloquea nada: decide el servidor.
 */
export function useFundInviteGate(enabled: boolean): { cause: FundInviteCause | null; loading: boolean } {
  const q = useMyPlanQuery(enabled);
  const fp = q.data?.fund_plan;
  let cause: FundInviteCause | null = null;
  if (fp) {
    if (fp.state === "not_configured") cause = "plan_missing";
    else if (fp.state === "expired") cause = "plan_expired";
    else if (fp.invitations_enabled === false) cause = "switch_off";
  }
  return { cause, loading: enabled && q.isLoading };
}

/** Más invitaciones pendientes (startups nuevas) que cupos libres: el aviso del spec 8.2. */
export function pendingExceedsFree(fp: MyFundPlan | undefined): boolean {
  return !!fp && typeof fp.pending_invitations_count === "number" && typeof fp.available === "number" && fp.pending_invitations_count > fp.available;
}
