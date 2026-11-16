import { formatPlanDate, type MyPlan } from "@/lib/plans";
import { DEFAULT_MAX_UPLOAD_BYTES } from "@/lib/uploadValidation";

// Textos de "Tu plan" de la startup (D90, D97, D101). Trato formal: sin voseo ni tuteo, infinitivos o formas impersonales.
// Sin precios, sin "Comprar" ni "Subir de plan", sin cuenta regresiva, sin cifras de ahorro, sin fechas prometidas.
// D101: Premium se muestra antes de estar construido para medir demanda. Todo lo que lo describe va en futuro o condicional
// y se presenta como "en desarrollo, con acceso anticipado"; nunca se afirma que ya lee planillas ni que está disponible hoy.
// Todo el estado sale del objeto `plan` que devuelve el servidor: nada se deduce en el cliente.

export const INCLUDED_IN_BASIC = "Incluye Data Room, Reporting, Roadmap, Asistente y carga manual.";
export const MEMBER_MANAGED_BY_OWNER = "El plan lo gestiona el dueño de la startup.";
export const CHECK_FAILED_TEXT = "No se pudo verificar el plan en este momento. Puede volver a intentarlo en unos segundos.";
const KEEPS_READING = "Después se puede seguir viendo y exportando todo lo cargado; solo se pausa la carga nueva con IA.";
const PREMIUM_INCLUDES =
  "Incluye todo lo de Basic y el acceso anticipado a la lectura de planillas y archivos con IA, una función en desarrollo.";

/** Etiqueta visible del bloque de Premium (D101). */
export const IN_DEVELOPMENT_LABEL = "En desarrollo";
export const EARLY_ACCESS_CTA = "Quiero acceso anticipado";
export const NO_COST_NOTE = "Sin costo ni compromiso en esta etapa.";

const MAX_MB = Math.round(DEFAULT_MAX_UPLOAD_BYTES / (1024 * 1024));

/** Bloque principal: el contraste entre la carga manual de hoy y lo que Premium propondrá. */
export const VALUE_HERO = {
  title: "De cargar a mano a que la plataforma lea su planilla",
  lead: "Premium está en desarrollo. Así funcionará la lectura de planillas, comparada con la carga manual de hoy.",
  todayTitle: "Hoy, con carga manual",
  today: [
    "Cada dato se carga a mano, período por período.",
    "Los números se copian desde la planilla a la plataforma.",
    "Cada métrica se elige y se crea por separado.",
  ],
  premiumTitle: "Con Premium",
  premium: [
    "Podrá subir la planilla que ya usa, en lugar de cargar cada período.",
    "La plataforma propondrá a qué métrica va cada dato.",
    "Los números saldrán de las celdas de su archivo; la IA no los calculará.",
    "Nada se guardará sin su confirmación.",
  ],
} as const;

export const HOW_IT_WORKS = {
  title: "Cómo funcionará, con un ejemplo",
  description: "Flujo previsto para Premium, hoy en desarrollo.",
  steps: [
    `Subir la planilla en formato .xlsx o .csv, de hasta ${MAX_MB} MB.`,
    "La plataforma la leerá y propondrá a qué métrica va cada dato.",
    "Usted revisará cada propuesta y podrá corregirla.",
    "Usted confirmará, y recién entonces se guardarán los datos.",
  ],
} as const;

export const STAYS_YOURS = {
  title: "Qué sigue siendo suyo",
  items: [
    "Nada se guardará sin su confirmación en pantalla.",
    "La carga manual sigue disponible siempre, con o sin Premium.",
    "Si Premium se pausa, se conserva todo lo cargado y se puede exportar.",
  ],
} as const;

/** Lo que Basic ya incluye hoy (D80, D90). */
export const BASIC_FEATURES = [
  "Data Room",
  "Reporting",
  "Roadmap",
  "Asistente",
  "Explicar métricas",
  "Responder preguntas sobre sus datos",
  "Generar fórmulas",
  "Carga manual",
] as const;

export type PlanFeatureRow = { name: string; basic: string; premium: string };

/** Tabla "Comparar planes". Premium no se muestra como "Incluido" en lo que todavía está en desarrollo. */
export const COMPARE_ROWS: PlanFeatureRow[] = [
  { name: "Data Room", basic: "Incluido", premium: "Incluido" },
  { name: "Reporting", basic: "Incluido", premium: "Incluido" },
  { name: "Roadmap", basic: "Incluido", premium: "Incluido" },
  { name: "Asistente", basic: "Incluido", premium: "Incluido" },
  { name: "Generar fórmulas", basic: "Incluido", premium: "Incluido" },
  { name: "Carga manual", basic: "Incluido", premium: "Incluido" },
  { name: "Lectura de planillas y archivos con IA", basic: "No incluido", premium: "En desarrollo, con acceso anticipado" },
];

export const EARLY_ACCESS_CLOSING = {
  title: "Acceso anticipado",
  owner: "Premium se está validando con las primeras startups. Para sumarse, se puede escribir al equipo desde este botón.",
  member: "Premium se está validando con las primeras startups. El pedido de acceso anticipado lo hace el dueño de la startup.",
} as const;

export type StartupPlanView = {
  title: string;
  body: string;
  /** Aviso previo (state=expiring). Hechos y fecha, sin urgencia. */
  notice: string | null;
  stateLabel: string;
  coveredBy: string;
  validity: string;
  /** Bloque de valor de Premium (en desarrollo): no se muestra si ya es Premium ni si no se pudo verificar. */
  showPremiumBlock: boolean;
  showRetry: boolean;
  /** ¿Tiene sentido ofrecer el contacto con el equipo? No si ya tiene Premium cubierto por un fondo ni si no se pudo verificar. */
  offerContact: boolean;
  /** Estado anónimo para la analítica de interés (D101): sin ids, nombres ni correos. */
  analyticsState: string;
};

function payerLabel(plan: MyPlan): string {
  if (plan.payer === "fund") return plan.payer_fund_name?.trim() || "Un fondo";
  if (plan.payer === "startup") return "Su startup";
  if (plan.payer === "granted") return "Acceso liberado";
  return "Ninguno";
}

export function describeStartupPlan(plan: MyPlan): StartupPlanView {
  const until = formatPlanDate(plan.valid_until);
  const fundName = plan.payer_fund_name?.trim() || "Su fondo";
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
      analyticsState: "check_failed",
    };
  }

  if (plan.state === "expired") {
    return {
      title: "Tu plan: Basic",
      body: `${until ? `El Premium venció el ${until}.` : "El Premium venció."} Se puede seguir viendo y exportando todo lo cargado.`,
      notice: null,
      stateLabel: "Vencido",
      coveredBy: "Ninguno",
      validity: until ? `Venció el ${until}` : "Venció",
      showPremiumBlock: true,
      showRetry: false,
      offerContact: true,
      analyticsState: "expired",
    };
  }

  const validity = until ? `Hasta el ${until}` : "Sin vencimiento";
  const stateLabel = plan.state === "expiring" ? "Por vencer" : "Vigente";

  if (plan.tier === "premium") {
    const granted = plan.payer === "granted";
    let body: string;
    if (granted) {
      body = until ? `Acceso liberado hasta el ${until}. ${PREMIUM_INCLUDES}` : `Acceso liberado. ${PREMIUM_INCLUDES}`;
    } else if (plan.payer === "fund") {
      body = `Premium incluido por ${fundName}. ${PREMIUM_INCLUDES} Este beneficio se mantiene mientras la conexión con ${fundName} esté activa.`;
      if (until) body += ` Vigente hasta el ${until}.`;
    } else {
      body = `Premium contratado por su startup. ${PREMIUM_INCLUDES}`;
      if (until) body += ` Vigente hasta el ${until}.`;
    }
    let notice: string | null = null;
    if (plan.state === "expiring" && until) {
      notice = granted ? `El acceso liberado vence el ${until}. ${KEEPS_READING}` : `El Premium vence el ${until}. ${KEEPS_READING}`;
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
      analyticsState: `premium_${plan.state}`,
    };
  }

  return {
    title: "Tu plan: Basic",
    body: plan.payer === "fund" ? `${fundName} cubre el plan Basic de su startup. ${INCLUDED_IN_BASIC}` : INCLUDED_IN_BASIC,
    notice: null,
    stateLabel,
    coveredBy,
    validity,
    showPremiumBlock: true,
    showRetry: false,
    offerContact: true,
    analyticsState: `basic_${plan.state}`,
  };
}
