import { SHEETS_VISIBLE } from "@/lib/features";
import { formatPlanDate, type MyPlan } from "@/lib/plans";
import { DEFAULT_MAX_UPLOAD_BYTES } from "@/lib/uploadValidation";

// Textos de "Tu plan" de la startup (D90, D97, D101). Trato de tú, cálido y directo (D104: toda la plataforma): sin usted, sin voseo.
// Sin precios, sin "Comprar" ni "Subir de plan", sin cuenta regresiva, sin cifras de ahorro, sin fechas prometidas.
// Premium se describe como función existente, en presente simple. El cobro y la activación se hacen fuera de la plataforma:
// el único camino es hablar con el equipo por correo. Sin compromisos comerciales (costo, plazos) que no tengan decisión.
// Todo el estado sale del objeto `plan` que devuelve el servidor: nada se deduce en el cliente.
// Revisión de permisos en curso: estos textos NO dicen quién puede subir planillas (dueño o también miembros) ni prometen
// "los mismos permisos" para el miembro. Tampoco dicen nada sobre entrenamiento de modelos ni cifras de cupos de IA.
// Fuente: docs/despliegue/mvp-tu-plan-descripciones.md (secciones 6, 12.4 y 12.5).

export const MEMBER_MANAGED_BY_OWNER = "El plan lo gestiona el dueño de tu startup.";
export const CHECK_FAILED_TEXT = "No pudimos verificar tu plan en este momento. Tus datos no cambian. Vuelve a intentarlo en unos segundos.";
const KEEPS_READING = SHEETS_VISIBLE
  ? "Si no se renueva, tu startup pasa a Basic: conservas todo lo cargado y tus reportes, y ya no puedes subir ni actualizar planillas."
  : "Si no se renueva, tu startup pasa a Basic y conservas todo lo cargado y tus reportes.";

export const PREMIUM_CONTACT_CTA = "Hablar sobre Premium";
/** Enlace a lo que puede hacer una IA conectada: lo usan Tu plan de la startup y del fondo. */
export const AI_CAN_DO_LINK = "Ver qué puede hacer una IA conectada";

const MAX_MB = Math.round(DEFAULT_MAX_UPLOAD_BYTES / (1024 * 1024));

/** Lo incluido se cuenta UNA sola vez en la pantalla. */
export const BASIC_FEATURES = ["Data Room", "Reporting", "Tareas", "Carga manual de datos"] as const;
/** El Asistente solo se lista cuando está disponible en la cuenta: lo no disponible no figura como incluido. */
export const ASSISTANT_FEATURE = "Asistente para consultar tus datos y generar fórmulas";
export const ASSISTANT_FEATURE_OWNER = "Asistente para consultar tus datos, generar fórmulas y crear métricas y reportes que tú confirmas";
export const PREMIUM_FEATURES: readonly string[] = SHEETS_VISIBLE
  ? ["Subir planillas .xlsx, .xls y .csv, y conectar Google Sheets", "Propuesta de a qué métrica va cada dato"]
  : ["Conexión con tu IA (por ejemplo, Claude) para consultar y cargar tus métricas"];
export const ASSISTANT_UNAVAILABLE = "El Asistente no está disponible en tu cuenta por ahora.";
export const ASSISTANT_UNAVAILABLE_FUND = "El Asistente no está disponible para tu fondo por ahora.";
export const ASSISTANT_UNVERIFIED = "No pudimos verificar tus consultas de IA en este momento.";

/** El único bloque de Premium: qué suma y cómo pedir información. */
const PREMIUM_OFFER_SHEETS = {
  title: "Premium",
  lead: "La plataforma lee tu planilla y te propone dónde va cada dato. Tú revisas y confirmas antes de que se guarde.",
  listTitle: "Además de lo que ya tienes:",
  items: [
    `Subes tu archivo .xlsx, .xls o .csv de hasta ${MAX_MB} MB, o conectas Google Sheets.`,
    "Los números salen de las celdas de tu archivo: la IA los ordena, no los calcula.",
    "Si una carga no era la correcta, la deshaces.",
  ],
  moreAi: "Tienes más consultas de IA al mes.",
  keeps: "Si Premium termina, conservas todo lo cargado y tus reportes.",
  member: "El plan lo gestiona el dueño de tu startup. Si te interesa Premium, coméntaselo.",
} as const;

// Texto de capacidad: dice qué incluye Premium, sin afirmar que la conexión esté operando hoy.
export const PREMIUM_OFFER: { title: string; lead: string; listTitle: string; items: readonly string[]; moreAi: string; keeps: string; member: string } = SHEETS_VISIBLE
  ? PREMIUM_OFFER_SHEETS
  : {
      ...PREMIUM_OFFER_SHEETS,
      lead: "Con Premium conectas tu IA, por ejemplo Claude, con los datos de tu startup.",
      listTitle: "Además de lo que ya tienes:",
      items: ["Consultas tus métricas desde tu IA.", "Cargas valores desde tu IA. Cada uno queda marcado como cargado desde una IA y puedes deshacer una carga reciente desde tu IA."],
      moreAi: "Tienes más consultas del Asistente al mes.",
    };

export type StartupPlanView = {
  title: string;
  body: string;
  /** Aviso previo (state=expiring). Hechos y fecha, sin urgencia. */
  notice: string | null;
  stateLabel: string;
  /** Vacío = no se muestra la fila "Cubierto por" (Basic sin pagador). */
  coveredBy: string;
  validity: string;
  /** Bloque de valor de Premium: no se muestra si ya es Premium ni si no se pudo verificar. */
  showPremiumBlock: boolean;
  showRetry: boolean;
  /** ¿Tiene sentido ofrecer el contacto con el equipo? No si ya tiene Premium cubierto por un fondo ni si no se pudo verificar. */
  offerContact: boolean;
  /** Estado anónimo para la analítica de interés (D101): sin ids, nombres ni correos. */
  analyticsState: string;
};

const CONNECTION_LABEL = "Tu conexión";
const CONNECTION_COVERS = "Tu conexión con un fondo cubre";

function payerLabel(plan: MyPlan): string {
  // La startup no ve el nombre del fondo que la cubre (el fondo decide qué dato suyo se muestra): siempre "Tu conexión", venga o no `payer_fund_name`.
  if (plan.payer === "fund") return CONNECTION_LABEL;
  if (plan.payer === "startup") return "Tu startup";
  if (plan.payer === "granted") return "Acceso liberado";
  return "";
}

export function describeStartupPlan(plan: MyPlan): StartupPlanView {
  const until = formatPlanDate(plan.valid_until);
  const owner = plan.can_manage;
  const coveredBy = payerLabel(plan);

  if (plan.state === "check_failed") {
    return {
      title: "Plan sin verificar",
      body: CHECK_FAILED_TEXT,
      notice: null,
      stateLabel: "Sin verificar",
      coveredBy: "Sin dato",
      validity: "Sin dato",
      showPremiumBlock: false,
      showRetry: true,
      offerContact: false,
      analyticsState: "check_failed",
    };
  }

  if (plan.state === "expired") {
    // El servidor devuelve `expired` mientras haya un Premium vencido y gane Basic: Basic en sí no está vencido.
    const premiumEnded = until ? `Tu Premium venció el ${until}.` : "Tu Premium venció.";
    // El Basic no tiene pagador ni vigencia: no se muestran los del Premium que terminó.
    return {
      title: "Plan Basic",
      body: `${premiumEnded} Conservas todo lo cargado y tus reportes.`,
      notice: null,
      stateLabel: "Vigente",
      coveredBy: "",
      validity: "Sin dato",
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
    const byFund = plan.payer === "fund";
    let body: string;
    if (granted) {
      body = until ? `Tienes Premium con acceso liberado hasta el ${until}.` : "Tienes Premium con acceso liberado.";
    } else if (byFund) {
      body = `${CONNECTION_COVERS} tu Premium mientras tu startup siga conectada.`;
    } else {
      body = "Premium contratado por tu startup.";
    }
    let notice: string | null = null;
    if (plan.state === "expiring" && until) {
      if (granted) notice = `Tu acceso liberado vence el ${until}. ${KEEPS_READING}${owner ? " Si quieres seguir con Premium, escríbenos." : ""}`;
      else if (byFund) notice = `La cobertura de tu conexión vence el ${until}. ${KEEPS_READING}`;
      else notice = `Tu Premium vence el ${until}. ${KEEPS_READING}`;
    }
    return {
      title: granted ? "Plan Premium (acceso liberado)" : "Plan Premium",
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

  // Basic: si vence la cobertura de Basic de un fondo no se pierde nada, así que no se marca "Por vencer" (UX-7).
  const byFund = plan.payer === "fund";
  return {
    title: "Plan Basic",
    // En Basic sin pagador no hay nada que explicar: lo incluido va en la lista.
    body: byFund ? `${CONNECTION_COVERS} el plan Basic de tu startup.` : "",
    notice: null,
    stateLabel: "Vigente",
    coveredBy,
    validity: byFund && plan.state === "expiring" && until ? `Cubierto por tu conexión hasta el ${until}` : validity,
    showPremiumBlock: true,
    showRetry: false,
    offerContact: true,
    analyticsState: `basic_${plan.state}`,
  };
}
