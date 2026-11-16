import { FUND_CAP_CAUSE, FUND_PLAN_EXPIRED_CAUSE, FUND_PLAN_MISSING_CAUSE } from "@/lib/connections";
import { formatPlanDate, useMyPlanQuery, type MyFundPlan } from "@/lib/plans";

// Vista del plan del fondo (investor). Trato de tú (D104).
// Todo sale de `get-plan` (`fund_plan`); jamás trae datos de las startups.

export type FundPlanView = {
  stateText: string;
  /** Por qué el fondo no puede conectar o invitar ahora; null si puede (o si no se pudo verificar). */
  cause: string | null;
  /** "3 de 10 conectadas, 2 reservadas por invitaciones. Te quedan 5 cupos libres." o null si no hay números para mostrar. */
  slotsText: string | null;
  validity: string;
};

// Plan del fondo: sin etiqueta Basic/Premium (DO-3). Solo vigencia, cupos y uso de IA.
export function describeFundPlan(fp: MyFundPlan): FundPlanView {
  const until = formatPlanDate(fp.plan_valid_until);
  const hasNumbers = fp.state !== "not_configured" && fp.state !== "check_failed" && typeof fp.connection_cap === "number";
  const reserved = fp.reserved_invites_count ?? 0;
  const free = typeof fp.available === "number" ? fp.available : null;
  let slotsText: string | null = null;
  if (hasNumbers) {
    slotsText = `${fp.connected_count ?? 0} de ${fp.connection_cap} conectadas, ${reserved} reservada${reserved === 1 ? "" : "s"} por invitaciones.`;
    if (free !== null && free > 0) slotsText += free === 1 ? " Te queda 1 cupo libre." : ` Te quedan ${free} cupos libres.`;
  }

  if (fp.state === "not_configured") {
    return { stateText: "Tu fondo todavía no tiene un plan configurado.", cause: FUND_PLAN_MISSING_CAUSE, slotsText: null, validity: "Sin dato" };
  }
  if (fp.state === "check_failed") {
    return { stateText: "No pudimos verificar el plan de tu fondo. Vuelve a intentarlo en unos segundos.", cause: null, slotsText: null, validity: "Sin dato" };
  }
  if (fp.state === "expired") {
    return {
      stateText: until ? `Tu plan venció el ${until}.` : "Tu plan venció.",
      cause: FUND_PLAN_EXPIRED_CAUSE,
      slotsText,
      validity: until ? `Venció el ${until}` : "Venció",
    };
  }
  const full = typeof fp.available === "number" ? fp.available <= 0 : typeof fp.connection_cap === "number" && (fp.occupied ?? 0) >= fp.connection_cap;
  const validity = until ? `Hasta el ${until}` : "Sin vencimiento";
  return {
    stateText:
      fp.state === "expiring" && until
        ? `Tu plan vence el ${until}. Después no podrás conectar startups nuevas; las que ya tienes siguen conectadas y sigues viendo lo que te comparten.`
        : "Tu plan está vigente.",
    cause: full ? FUND_CAP_CAUSE : null,
    slotsText,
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
