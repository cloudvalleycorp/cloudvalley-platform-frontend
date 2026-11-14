import { FUND_CAP_CAUSE, FUND_PLAN_EXPIRED_CAUSE, FUND_PLAN_MISSING_CAUSE } from "@/lib/connections";
import { formatPlanDate, useMyPlanQuery, type MyFundPlan } from "@/lib/plans";

// Vista del plan del fondo (investor). Registro FORMAL (D86): sin voseo ni tuteo, tercera persona o "su fondo".
// Todo sale de `get-plan` (`fund_plan`); jamás trae datos de las startups.

export type FundPlanView = {
  stateText: string;
  /** Por qué el fondo no puede conectar o invitar ahora; null si puede (o si no se pudo verificar). */
  cause: string | null;
  /** "Cupos: 3 de 10, 2 reservados por invitaciones" o null si no hay números para mostrar. */
  slotsText: string | null;
  validity: string;
  planLabel: string;
};

export function describeFundPlan(fp: MyFundPlan): FundPlanView {
  const until = formatPlanDate(fp.plan_valid_until);
  const planLabel = fp.plan === "premium" ? "Premium" : fp.plan === "basic" ? "Basic" : "—";
  const hasNumbers = fp.state !== "not_configured" && fp.state !== "check_failed" && typeof fp.connection_cap === "number";
  const reserved = fp.reserved_invites_count ?? 0;
  const slotsText = hasNumbers
    ? `Cupos: ${fp.connected_count ?? 0} de ${fp.connection_cap}, ${reserved} reservado${reserved === 1 ? "" : "s"} por invitaciones`
    : null;

  if (fp.state === "not_configured") {
    return { stateText: "Su fondo todavía no tiene un plan configurado.", cause: FUND_PLAN_MISSING_CAUSE, slotsText: null, validity: "—", planLabel: "—" };
  }
  if (fp.state === "check_failed") {
    return { stateText: "No pudimos verificar el plan de su fondo ahora. Intente nuevamente en un momento.", cause: null, slotsText: null, validity: "—", planLabel: "—" };
  }
  if (fp.state === "expired") {
    return {
      stateText: "El plan de su fondo está vencido.",
      cause: FUND_PLAN_EXPIRED_CAUSE,
      slotsText,
      validity: until ? `Venció el ${until}` : "Venció",
      planLabel,
    };
  }
  const full = typeof fp.available === "number" ? fp.available <= 0 : typeof fp.connection_cap === "number" && (fp.occupied ?? 0) >= fp.connection_cap;
  const validity = until ? `Hasta el ${until}` : "Sin vencimiento";
  return {
    stateText:
      fp.state === "expiring" && until
        ? `El plan de su fondo vence el ${until}. Después no podrá conectar nuevas startups; lo ya compartido seguirá visible en solo lectura.`
        : "Su plan está vigente.",
    cause: full ? FUND_CAP_CAUSE : null,
    slotsText,
    validity,
    planLabel,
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
