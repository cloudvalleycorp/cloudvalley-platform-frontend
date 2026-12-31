// Catálogo de textos de la pantalla "Permitir" (docs/mcp/spec-pantalla-permitir.md v3.5, secciones 4.3, 5 y 6). Una sola fuente por mensaje.
// Trato de tú (D104), sin guiones largos, sin emojis y sin signos de exclamación. En toda la pantalla se dice "conexión de IA".
// `{cliente}` es un dato de un tercero: llega ya saneado y se pinta siempre como texto, nunca como HTML.
// PROVISIONAL: la línea de otras apps y responsabilidad (g10.10) y las líneas de "Podrá / No podrá" esperan la revisión de
// `owners-stakeholders` y de la parte legal (MCP-37). No son los textos legales finales.

export type OrgKind = "startup" | "fondo";

/** Nombre a usar cuando el servidor no mandó el del cliente (un rechazo no lo trae). */
export const CLIENT_FALLBACK = "tu app de IA";

const owner = (kind: OrgKind) => `el dueño de tu ${kind}`;

export const mcpConsentText = {
  state_title: "Conexión de IA",
  loading_label: "Verificando el pedido de conexión de IA…",
  go_cloudvalley: "Ir a CloudValley",
  go_settings: "Ir a Configuración",
  go_plan: "Ir a Tu plan",
  go_invitations: "Ver mis invitaciones",
  retry: "Probar de nuevo",
  back_to_client: (client: string) => `Volver a ${client}`,
  back_to_client_busy: (client: string) => `Volviendo a ${client}…`,
  back_failed: (client: string) => `No pudimos volver a ${client}. Prueba de nuevo.`,

  // Estados de la tabla 5
  link: "Este pedido de conexión de IA venció, ya se usó o se abrió en otro navegador. Vuelve a la app de IA, pulsa Conectar otra vez y abre el correo en este mismo navegador.",
  limit_member: (client: string, kind: OrgKind) =>
    `Llegaste al máximo de conexiones de IA activas. Si tienes conexiones de IA activas, desconecta una en Configuración y vuelve a pulsar Conectar en ${client}. Si no, pídele a ${owner(kind)} que revise las conexiones de IA.`,
  limit_owner: (client: string) =>
    `Llegaste al máximo de conexiones de IA activas. Si tienes conexiones de IA activas, desconecta una en Configuración y vuelve a pulsar Conectar en ${client}. Si no, escríbenos a team@cloudvalley.vc.`,
  plan_no_ai_owner: (client: string) => `Tu plan actual no incluye usar CloudValley desde ${client}. Mira qué incluye cada plan en Tu plan.`,
  plan_no_ai_member: (client: string) => `Tu plan actual no incluye usar CloudValley desde ${client}. Pídele al dueño de tu startup que lo revise en Tu plan.`,
  admin_role: (client: string) => `Las cuentas de administrador no conectan ${client}.`,
  no_org: (client: string) => `Tu cuenta todavía no está en una startup ni en un fondo. Cuando te acepten, podrás conectar ${client}.`,
  owners_only: (client: string, kind: OrgKind) => `Por ahora solo el dueño de tu ${kind} puede conectar ${client}.`,
  org_changed: (client: string) => `Tu cuenta cambió desde que abriste esta pantalla. Vuelve a ${client} y empieza otra vez.`,
  not_enabled: (kind: OrgKind) => `Tu ${kind} todavía no tiene esta función activada. Escríbenos a team@cloudvalley.vc.`,
  unavailable: (client: string) => `Conectar ${client} no está disponible por ahora. Inténtalo más tarde.`,
  unavailable_no_config: "Conectar una app de IA no está disponible por ahora. Inténtalo más tarde.",
  other: (client: string) => `No se puede continuar con esta conexión de IA. Vuelve a ${client} y pulsa Conectar otra vez.`,
  verify_failed: "No pudimos verificar la conexión de IA. Prueba de nuevo en unos minutos.",
  finish_failed: (client: string) => `No pudimos terminar de conectar ${client}. Vuelve a ${client} y pulsa Conectar otra vez.`,
  session_ended: (client: string) => `Tu sesión terminó. Vuelve a ${client} y pulsa Conectar otra vez.`,

  // Panel de reautenticación (4.3)
  reauth_body: (client: string, email: string) => `Para conectar ${client}, confirma que eres tú. Te enviaremos un enlace a ${email}. Ábrelo en este mismo navegador.`,
  reauth_action: "Enviarme el enlace",
  reauth_sent: "Revisa tu correo y abre el enlace. Seguirás en una pestaña nueva y puedes cerrar esta.",
  reauth_no_email: (client: string) => `No pudimos enviar el enlace. Vuelve a ${client} y pulsa Conectar otra vez.`,

  // Página Permitir (sección 6)
  title: (client: string) => `Conectar ${client} con CloudValley`,
  warning: "Continúa solo si acabas de pedir esta conexión desde la app de IA. Si no, no conectes.",
  who: (email: string | null, org: string, kind: OrgKind, isOwner: boolean) =>
    `${email ? `Entras como ${email} y c` : "C"}onectas ${org}, tu ${kind}, como ${isOwner ? "Dueño" : "Miembro"}.`,
  can_startup: "Podrá: consultar las métricas y la memoria de tu startup, proponer entradas de memoria que tú confirmas y cargar valores de tus métricas; una carga reciente la puedes deshacer desde tu IA. No podrá: cambiar fórmulas ni ver datos de otras startups.",
  can_fund: "Podrá: consultar las métricas publicadas de las startups conectadas a tu fondo y la memoria del fondo, y proponer entradas de memoria. No podrá: modificar datos de las startups ni cargar valores.",
  other_apps: (client: string, kind: OrgKind) =>
    `${client} puede llevar lo que lea de CloudValley a otras apps que tengas conectadas en ${client}. Tu ${kind} es responsable de ese uso.`,
  duration: (client: string, days: number | null) =>
    `La conexión ${days === null ? "vence con el tiempo" : `dura ${days === 1 ? "1 día" : `${days} días`}`}, aunque cierres sesión en CloudValley. Puedes desconectar ${client} en Configuración.`,
  replaces: (client: string) => `Ya tienes ${client} conectado. Esta conexión lo reemplazará.`,
  fund_memory: "Lo que tu fondo anote en la memoria se conserva aunque una startup se desconecte.",
  allow: (client: string) => `Permitir a ${client}`,
  allow_busy: (client: string) => `Conectando ${client}…`,
  deny: "No conectar",
  deny_busy: "Cancelando…",
} as const;
