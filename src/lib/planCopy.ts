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

export const INCLUDED_IN_BASIC = "Tu startup tiene todo lo necesario para cargar datos a mano, armar Reportes y usar el Asistente.";
export const INCLUDED_IN_BASIC_MEMBER = "Tu startup puede cargar datos a mano, armar Reportes y usar el Asistente para consultar los datos.";
export const MEMBER_MANAGED_BY_OWNER = "El plan lo gestiona el dueño de tu startup.";
export const CHECK_FAILED_TEXT = "No pudimos verificar tu plan en este momento. Tus datos no cambian. Vuelve a intentarlo en unos segundos.";
const KEEPS_READING =
  "Si no se renueva, tu startup pasa a Basic: conservas todo lo cargado y tus Reportes, y ya no puedes subir ni actualizar planillas.";
const PREMIUM_INCLUDES =
  "Además de todo lo de Basic, subes tus planillas, la plataforma te propone dónde va cada dato y tienes más consultas de IA al mes.";
const PREMIUM_INCLUDES_MEMBER = "Además de todo lo de Basic, tu startup puede subir planillas y tiene más consultas de IA al mes.";

export const PREMIUM_CONTACT_CTA = "Hablar con el equipo sobre Premium";

const MAX_MB = Math.round(DEFAULT_MAX_UPLOAD_BYTES / (1024 * 1024));

/** Bloque principal: el contraste entre la carga manual y la lectura de planillas con Premium. */
export const VALUE_HERO = {
  title: "Sube tu planilla en lugar de copiar números",
  lead: "Con Premium, la plataforma lee la planilla que ya usas y te propone dónde va cada dato. Tú revisas, corriges lo que haga falta y confirmas: solo entonces se guardan los datos.",
  todayTitle: "Hoy, con carga manual",
  today: ["Copias cada número de tu planilla, métrica por métrica y mes por mes.", "Cada mes repites la misma carga."],
  premiumTitle: "Con Premium",
  premium: [
    `Subes el archivo .xlsx, .xls o .csv que ya usas, de hasta ${MAX_MB} MB, o conectas tu Google Sheets.`,
    "Los números salen de las celdas de tu archivo: la IA ordena los datos, no los calcula.",
    "Tienes más consultas de IA al mes para el Asistente y para leer planillas.",
    "Si una carga no era la correcta, la deshaces.",
  ],
} as const;

export const STAYS_YOURS = {
  title: "Si cambias de plan",
  items: [
    "La carga manual está en los dos planes.",
    "Si Premium termina, conservas todo lo cargado y tus Reportes.",
    "Los fondos conectados ven lo que compartes con ellos, con Basic o con Premium.",
  ],
} as const;

/** Lo que Basic ya incluye hoy (D80, D90). */
export const BASIC_FEATURES = [
  "Data Room",
  "Reporting",
  "Roadmap",
  "Carga manual",
  "Asistente que responde sobre tus datos y genera fórmulas",
] as const;
/** Se suma solo en la vista de quien gestiona el plan. */
export const BASIC_FEATURES_OWNER_EXTRA = ["Asistente que crea métricas y Reportes cuando lo confirmas"] as const;
/** Lo que se suma con Premium. Sin decir quién sube las planillas. */
export const PREMIUM_FEATURES = [
  "Subir planillas .xlsx, .xls y .csv, y conectar Google Sheets",
  "Propuesta de a qué métrica va cada dato",
  "Más consultas de IA al mes",
] as const;

export const ASSISTANT_EXAMPLE_OWNER =
  'Prueba pedirle al Asistente: "Arma un Reporte de este mes con mis métricas principales". Te muestra la propuesta y lo crea cuando confirmas.';
export const ASSISTANT_EXAMPLE_MEMBER = 'Prueba preguntarle al Asistente: "¿Qué cambió en mis métricas frente al mes pasado?"';

export type PlanFeatureRow = { name: string; basic: string; premium: string };

/** Tabla "Comparar planes". */
export const STORAGE_ROW_NAME = "Espacio para tus documentos";

export const COMPARE_ROWS: PlanFeatureRow[] = [
  { name: "Data Room, Reporting y Roadmap", basic: "Incluido", premium: "Incluido" },
  { name: "Carga manual", basic: "Incluido", premium: "Incluido" },
  { name: "Asistente: responde, explica y genera fórmulas", basic: "Incluido", premium: "Incluido" },
  { name: "Asistente que escribe: crea métricas y Reportes cuando lo confirmas", basic: "Incluido, con consultas mensuales", premium: "Incluido, con más consultas mensuales" },
  // El valor de esta fila lo completa la pantalla con lo que entrega el servidor; sin dato, "Según tu plan".
  { name: STORAGE_ROW_NAME, basic: "Según tu plan", premium: "Según tu plan" },
  { name: "Lectura de planillas y archivos con IA (.xlsx, .xls, .csv y Google Sheets)", basic: "No incluido", premium: "Incluido" },
];

export const COMPARE_FOOTER = {
  yours: "Lo que ya cargaste siempre sigue siendo tuyo.",
  contact: "Si necesitas más espacio o la lectura de archivos con IA, escríbenos a",
} as const;

export const PREMIUM_CONTACT_CLOSING = {
  owner: "Escríbenos para conocer Premium y cómo activarlo para tu startup.",
  member: "El plan lo gestiona el dueño de tu startup. Si te interesa Premium, coméntaselo.",
} as const;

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
  const bodyBasic = owner ? INCLUDED_IN_BASIC : INCLUDED_IN_BASIC_MEMBER;
  const premiumInc = owner ? PREMIUM_INCLUDES : PREMIUM_INCLUDES_MEMBER;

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
    const byFund = plan.payer === "fund";
    return {
      title: "Plan Basic",
      body: `${premiumEnded} Conservas todo lo cargado y tus Reportes. ${byFund ? `${CONNECTION_COVERS} el plan Basic de tu startup.` : bodyBasic}`,
      notice: null,
      stateLabel: "Vigente",
      coveredBy,
      validity: byFund ? "Sin dato" : "Sin vencimiento",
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
      body = `${until ? `Tienes Premium con acceso liberado hasta el ${until}.` : "Tienes Premium con acceso liberado."} ${premiumInc}`;
    } else if (byFund) {
      body = `${CONNECTION_COVERS} tu Premium mientras tu startup siga conectada. ${premiumInc}`;
    } else {
      body = `Premium contratado por tu startup. ${premiumInc}`;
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
    body: byFund ? `${CONNECTION_COVERS} el plan Basic de tu startup. ${bodyBasic}` : bodyBasic,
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
