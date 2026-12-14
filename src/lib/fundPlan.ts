import {
  FUND_CAP_BASE,
  FUND_CAP_CAUSE,
  FUND_CAP_OWNER,
  FUND_MEMBER_ASK,
  FUND_PLAN_EXPIRED_BASE,
  FUND_PLAN_EXPIRED_CAUSE,
  FUND_PLAN_MISSING_BASE,
  FUND_PLAN_MISSING_CAUSE,
  CONTACT_EMAIL,
  FUND_PLAN_EXPIRED_OWNER,
  FUND_PLAN_MISSING_OWNER,
} from "@/lib/connections";
import { formatPlanDate, useMyPlanQuery, type MyFundPlan } from "@/lib/plans";

// Vista del plan del fondo (investor). Trato de tú (D104).
// Todo sale de `get-plan` (`fund_plan`); jamás trae datos de las startups.

export type FundPlanView = {
  stateText: string;
  /** Por qué el fondo no puede conectar o invitar ahora; null si puede (o si no se pudo verificar). */
  cause: string | null;
  /**
   * "3 de 10. Te quedan 5 lugares disponibles. 2 lugares están reservados por invitaciones." o null si no hay números para mostrar.
   * "Reservadas" son las invitaciones a startups que ya existen; "pendientes" (solo el dueño las recibe) son las de startups nuevas y no reservan cupo.
   */
  slotsSummary: string | null;
  validity: string;
};

// Plan del fondo: el dueño y los miembros ven vigencia, "N de M conectadas" y uso de IA. El fondo no tiene etiqueta Basic o Premium: el Premium es de cada startup (seats).
export function describeFundPlan(fp: MyFundPlan): FundPlanView {
  const until = formatPlanDate(fp.plan_valid_until);
  const hasNumbers = fp.state !== "not_configured" && fp.state !== "check_failed" && typeof fp.connection_cap === "number";
  const reserved = fp.reserved_invites_count ?? 0;
  const free = typeof fp.available === "number" ? fp.available : null;
  let slotsSummary: string | null = null;
  if (hasNumbers) {
    // Solo lo que dice algo: las reservas y las invitaciones pendientes se nombran únicamente cuando existen.
    slotsSummary = `${fp.connected_count ?? 0} de ${fp.connection_cap}.`;
    if (free !== null && free > 0) slotsSummary += free === 1 ? " Te queda 1 lugar disponible." : ` Te quedan ${free} lugares disponibles.`;
    if (reserved > 0) slotsSummary += reserved === 1 ? " 1 lugar está reservado por una invitación." : ` ${reserved} lugares están reservados por invitaciones.`;
    const p = fp.pending_invitations_count;
    if (typeof p === "number" && p > 0) {
      const plus = fp.pending_invitations_truncated ? "+" : "";
      slotsSummary += p === 1 && !plus ? " 1 invitación a una startup nueva sigue pendiente y no reserva lugar." : ` ${p}${plus} invitaciones a startups nuevas siguen pendientes y no reservan lugar.`;
    }
  }

  if (fp.state === "not_configured") {
    return { stateText: "Tu fondo todavía no tiene un plan configurado.", cause: FUND_PLAN_MISSING_CAUSE, slotsSummary: null, validity: "Sin dato" };
  }
  if (fp.state === "check_failed") {
    return { stateText: "No pudimos verificar el plan de tu fondo. Vuelve a intentarlo en unos segundos.", cause: null, slotsSummary: null, validity: "Sin dato" };
  }
  if (fp.state === "expired") {
    return {
      stateText: until ? `Tu plan venció el ${until}.` : "Tu plan venció.",
      cause: FUND_PLAN_EXPIRED_CAUSE,
      slotsSummary,
      validity: until ? `Venció el ${until}` : "Venció",
    };
  }
  const full = typeof fp.available === "number" ? fp.available <= 0 : typeof fp.connection_cap === "number" && (fp.occupied ?? 0) >= fp.connection_cap;
  const validity = until ? `Hasta el ${until}` : "Sin vencimiento";
  return {
    stateText:
      fp.state === "expiring" && until
        ? `Tu plan vence el ${until}. Después no podrás conectar startups nuevas; las que ya tienes siguen conectadas y sigues viendo lo que te comparten.`
        // Vigente sin avisos: la fila "Vigencia" ya lo dice.
        : "",
    cause: full ? FUND_CAP_CAUSE : null,
    slotsSummary,
    validity,
  };
}

/**
 * Para los botones de aprobar e invitar: ¿hay cupo? Mientras carga, o si falla la lectura, no se bloquea nada (decide el servidor,
 * que igual responde 409 `connection_limit_reached`). El bloqueo del cliente es solo una ayuda para explicar la causa.
 */
export function useFundConnectGate(enabled: boolean): { cause: string | null; loading: boolean; until: string | null } {
  const q = useMyPlanQuery(enabled);
  const fp = q.data?.fund_plan;
  return { cause: fp ? describeFundPlan(fp).cause : null, loading: enabled && q.isLoading, until: fp ? formatPlanDate(fp.plan_valid_until) || null : null };
}

/**
 * Aviso único de la causa por la que el fondo no conecta (el texto de `describeFundPlan().cause`), según quién lo lee:
 * el dueño recibe el contacto para actuar; el miembro, la pista de pedírselo al dueño. El vencimiento lleva su fecha y solo
 * dice que las startups conectadas siguen conectadas si de verdad hay alguna.
 */
export function fundCauseNotice(cause: string, o: { isOwner: boolean; hasConnections: boolean; until: string | null }): string {
  const tail = (owner: string) => (o.isOwner ? owner : FUND_MEMBER_ASK);
  if (cause === FUND_PLAN_EXPIRED_CAUSE) {
    const base = o.until ? FUND_PLAN_EXPIRED_BASE.replace("venció.", `venció el ${o.until}.`) : FUND_PLAN_EXPIRED_BASE;
    const keep = o.hasConnections ? " Las startups que ya tienes siguen conectadas y sigues viendo lo que te comparten." : "";
    return `${base}${keep} ${tail(FUND_PLAN_EXPIRED_OWNER)}`;
  }
  if (cause === FUND_PLAN_MISSING_CAUSE) return `${FUND_PLAN_MISSING_BASE} ${tail(FUND_PLAN_MISSING_OWNER)}`;
  if (cause === FUND_CAP_CAUSE) return `${FUND_CAP_BASE} ${tail(FUND_CAP_OWNER)}`;
  return cause;
}

export type FundInviteCause = "plan_missing" | "plan_expired" | "switch_off";

/** Texto visible de cada causa que impide invitar startups nuevas. */
export const FUND_INVITE_CAUSE_TEXT: Record<FundInviteCause, string> = {
  plan_missing: FUND_PLAN_MISSING_CAUSE,
  plan_expired: `El plan de tu fondo venció, así que no puedes enviar invitaciones nuevas. Para renovarlo, escribe a ${CONTACT_EMAIL}.`,
  switch_off: `Esta función aún no está activa para tu fondo. Escribe a ${CONTACT_EMAIL}.`,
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

/** Más invitaciones pendientes (startups nuevas) que lugares disponibles: el aviso del spec 8.2. */
export function pendingExceedsFree(fp: MyFundPlan | undefined): boolean {
  return !!fp && typeof fp.pending_invitations_count === "number" && typeof fp.available === "number" && fp.pending_invitations_count > fp.available;
}
