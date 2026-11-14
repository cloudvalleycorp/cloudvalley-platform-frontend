import { formatPlanDate, type MyPlan } from "@/lib/plans";

// Textos de "Tu plan" (D90, mvp-modelo-comercial.md 6.2 y 18.3). Voseo, sin precios, sin cuenta regresiva ni presión.
// Todo sale del objeto `plan` que devuelve el servidor: nada se deduce en el cliente.

export const INCLUDED_IN_BASIC = "Incluye Data Room, Reporting, Roadmap, Asistente y carga manual.";
export const PREMIUM_ADDS = "Lectura de planillas y archivos, disponible por acuerdo con el equipo.";
export const MEMBER_MANAGED_BY_OWNER = "Lo gestiona el dueño de tu startup.";
export const CHECK_FAILED_TEXT = "No pudimos verificar tu plan ahora. Reintentá en un momento.";
const KEEPS_READING = "Después seguís viendo y exportando todo lo que cargaste; solo se pausa la carga nueva con IA.";

export type StartupPlanView = {
  title: string;
  body: string;
  /** Aviso previo (state=expiring). Hechos y fecha, sin urgencia. */
  notice: string | null;
  stateLabel: string;
  coveredBy: string;
  validity: string;
  showPremiumBlock: boolean;
  showRetry: boolean;
  /** ¿Tiene sentido ofrecer el contacto con el equipo? No si ya tiene Premium cubierto por un fondo ni si no se pudo verificar. */
  offerContact: boolean;
};

function payerLabel(plan: MyPlan): string {
  if (plan.payer === "fund") return plan.payer_fund_name?.trim() || "Un fondo";
  if (plan.payer === "startup") return "Tu startup";
  if (plan.payer === "granted") return "Acceso liberado";
  return "Ninguno";
}

export function describeStartupPlan(plan: MyPlan): StartupPlanView {
  const until = formatPlanDate(plan.valid_until);
  const fundName = plan.payer_fund_name?.trim() || "Tu fondo";
  const coveredBy = payerLabel(plan);

  if (plan.state === "check_failed") {
    return {
      title: "Tu plan",
      body: CHECK_FAILED_TEXT,
      notice: null,
      stateLabel: "Sin verificar",
      coveredBy: "—",
      validity: "—",
      showPremiumBlock: false,
      showRetry: true,
      offerContact: false,
    };
  }

  if (plan.state === "expired") {
    return {
      title: "Tu plan: Basic",
      body: `${until ? `Tu Premium venció el ${until}.` : "Tu Premium venció."} Seguís viendo y exportando todo lo que cargaste. Para volver a cargar con IA, hablá con el equipo.`,
      notice: null,
      stateLabel: "Vencido",
      coveredBy: "Ninguno",
      validity: until ? `Venció el ${until}` : "Venció",
      showPremiumBlock: true,
      showRetry: false,
      offerContact: true,
    };
  }

  const validity = until ? `Hasta el ${until}` : "Sin vencimiento";
  const stateLabel = plan.state === "expiring" ? "Por vencer" : "Vigente";

  if (plan.tier === "premium") {
    const granted = plan.payer === "granted";
    let body: string;
    if (granted) {
      body = until
        ? `Tenés acceso liberado hasta el ${until}. ${KEEPS_READING}`
        : "Tenés acceso liberado. Incluye la lectura de planillas y archivos con IA, además de todo lo de Basic.";
    } else {
      body = "Tu plan incluye la lectura de planillas y archivos con IA, además de todo lo de Basic.";
      if (plan.payer === "fund") body += ` Cubierto por ${fundName}.`;
      if (until) body += ` Vigente hasta el ${until}.`;
    }
    let notice: string | null = null;
    if (plan.state === "expiring" && until) {
      notice = granted ? `Tu acceso liberado vence el ${until}. ${KEEPS_READING}` : `Tu Premium vence el ${until}. ${KEEPS_READING}`;
    }
    return {
      title: granted ? "Tu plan: Premium (acceso liberado)" : "Tu plan: Premium",
      body,
      notice,
      stateLabel,
      coveredBy,
      validity,
      showPremiumBlock: false,
      showRetry: false,
      offerContact: plan.payer !== "fund",
    };
  }

  return {
    title: "Tu plan: Basic",
    body: plan.payer === "fund" ? `${fundName} cubre tu plan Basic. ${INCLUDED_IN_BASIC}` : INCLUDED_IN_BASIC,
    notice: null,
    stateLabel,
    coveredBy,
    validity,
    showPremiumBlock: true,
    showRetry: false,
    offerContact: true,
  };
}
