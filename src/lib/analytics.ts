// Analítica de producto mínima con PostHog (D121). ÚNICO archivo que importa posthog.
// - Activa solo con VITE_POSTHOG_KEY y en el hostname de producción: local y vistas previas no envían nada.
// - Solo captura después de iniciar sesión, con lista blanca de eventos y propiedades. Nunca nombre, correo, nombres de organización, títulos,
//   valores ni contenido. Las URL pueden llevar tokens e ids: no se envía ninguna (ver `sanitizeEvent`).
// - Sin cookies ni almacenamiento, sin autocaptura, grabación, mapas de calor, encuestas ni scripts remotos.
// - Nunca bloquea ni rompe una acción: todo va en try/catch y sin esperar respuesta.
import posthog from "posthog-js/dist/module.no-external";

export const ANALYTICS_HOSTNAME = "platform.cloudvalley.vc";
export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";

/** Eventos permitidos y las propiedades que admite cada uno. */
export const EVENT_PROPERTIES = {
  session_started: [],
  section_viewed: ["section"],
  startup_created: [],
  connection_established: [],
  data_loaded: ["kind"],
  report_created: [],
  report_shared: [],
  assistant_message_sent: [],
  claude_connect_clicked: [],
} as const;
export type AnalyticsEvent = keyof typeof EVENT_PROPERTIES;
export type DataLoadedKind = "document" | "workbook" | "manual";

export const PERSON_PROPERTIES = ["role", "org_type", "org_id", "is_owner"] as const;
export type AnalyticsIdentity = { userId: string; role: string; orgType: "startup" | "fund" | null; orgId: string | null; isOwner: boolean };

/** Propiedades internas que PostHog necesita para atribuir el evento. Ninguna lleva URL, referrer, título ni datos de la persona. */
const SYSTEM_PROPERTIES = [
  "token",
  "distinct_id",
  "$device_id",
  "$user_id",
  "$anon_distinct_id",
  "$is_identified",
  "$process_person_profile",
  "$insert_id",
  "$time",
  "$lib",
  "$lib_version",
  "$session_id",
  "$window_id",
] as const;

/** Patrones de las secciones con sesión. Nunca viaja la ruta real. Las rutas públicas (login, registro, invitaciones) no se informan. */
export const SECTION_PATTERNS = [
  "/dashboard",
  "/roadmap",
  "/metrics",
  "/metrics/:metricId",
  "/growth-tracker/sheets",
  "/reporting",
  "/reporting/:reportId",
  "/data-room",
  "/settings",
  "/plan",
  "/funds/:fund_id",
  "/admin",
  "/admin/startup/:id",
  "/admin/companies",
  "/admin/users",
  "/admin/funds",
  "/admin/funds/:id",
  "/admin/financial-data",
  "/admin/plans",
  "/admin/roadmap",
  "/admin/connections",
  "/overview",
  "/portfolio",
  "/companies/:company_id",
  "/tasks",
  "/requisitos",
  "/conexiones",
] as const;

/** Patrón de la sección a la que corresponde una ruta, o null si no es una sección conocida. Los patrones sin parámetros ganan. */
export function sectionPattern(pathname: string): string | null {
  const parts = pathname.replace(/\/+$/, "").toLowerCase().split("/");
  const matches = SECTION_PATTERNS.filter((pattern) => {
    const p = pattern.split("/");
    return p.length === parts.length && p.every((seg, i) => (seg.startsWith(":") ? parts[i] !== "" : seg === parts[i]));
  });
  return matches.sort((a, b) => a.split(":").length - b.split(":").length)[0] ?? null;
}

type OutgoingEvent = { event: string; properties?: Record<string, unknown>; $set?: Record<string, unknown>; $set_once?: Record<string, unknown> };

const pick = (source: Record<string, unknown> | undefined, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(source ?? {}).filter(([k]) => keys.includes(k)));

/**
 * `before_send`: último filtro antes de salir. Descarta eventos fuera de la lista y deja SOLO las propiedades permitidas, así que
 * `$current_url`, `$pathname`, `$referrer`, `$title`, `$initial_*` y cualquier otra propiedad automática desaparecen.
 */
export function sanitizeEvent<E extends OutgoingEvent>(data: E | null): E | null {
  if (!data) return null;
  const known = Object.prototype.hasOwnProperty.call(EVENT_PROPERTIES, data.event);
  if (!known && data.event !== "$identify" && data.event !== "$set") return null;
  const own: readonly string[] = known ? EVENT_PROPERTIES[data.event as AnalyticsEvent] : [];
  const properties = pick(data.properties, [...SYSTEM_PROPERTIES, ...own]);
  const nestedSet = data.properties?.$set as Record<string, unknown> | undefined;
  if (nestedSet) properties.$set = pick(nestedSet, PERSON_PROPERTIES);
  const clean = { ...data, properties } as E;
  if (data.$set) clean.$set = pick(data.$set, PERSON_PROPERTIES);
  delete clean.$set_once;
  return clean;
}

let initialized = false;
let currentUser: string | null = null;

function config(): { key: string; host: string } | null {
  const key = (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim();
  if (!key || typeof window === "undefined" || window.location.hostname !== ANALYTICS_HOSTNAME) return null;
  const host = (import.meta.env.VITE_POSTHOG_HOST as string | undefined)?.trim();
  return { key, host: host || DEFAULT_POSTHOG_HOST };
}

function ensureClient(): boolean {
  const c = config();
  if (!c) return false;
  if (initialized) return true;
  posthog.init(c.key, {
    api_host: c.host,
    autocapture: false,
    rageclick: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_performance: false,
    capture_dead_clicks: false,
    capture_exceptions: false,
    capture_heatmaps: false,
    enable_heatmaps: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_product_tours: true,
    disable_conversations: true,
    disable_web_experiments: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    advanced_disable_toolbar_metrics: true,
    disable_scroll_properties: true,
    persistence: "memory",
    person_profiles: "identified_only",
    save_referrer: false,
    save_campaign_params: false,
    before_send: (event) => sanitizeEvent(event),
  });
  initialized = true;
  return true;
}

function safely(action: () => void): void {
  try {
    action();
  } catch {
    // La analítica nunca afecta a la aplicación.
  }
}

/** Identifica a la persona con sesión (id interno). Cambiar de usuario reinicia primero; `session_started` sale una vez por identificación. */
export function identifyUser(identity: AnalyticsIdentity): void {
  safely(() => {
    if (!identity.userId || !ensureClient()) return;
    const props = { role: identity.role, org_type: identity.orgType, org_id: identity.orgId, is_owner: identity.isOwner };
    const changed = currentUser !== identity.userId;
    if (changed && currentUser) posthog.reset();
    currentUser = identity.userId;
    posthog.identify(identity.userId, props);
    if (changed) track("session_started");
  });
}

/** Al cerrar sesión (o perderla): olvida a la persona. */
export function resetAnalytics(): void {
  safely(() => {
    if (!currentUser) return;
    currentUser = null;
    posthog.reset();
  });
}

/** Registra un evento permitido. Solo con sesión identificada y solo con sus propiedades de la lista blanca. */
export function track(event: AnalyticsEvent, properties: { section?: string; kind?: DataLoadedKind } = {}): void {
  safely(() => {
    if (!initialized || !currentUser) return;
    posthog.capture(event, pick(properties as Record<string, unknown>, EVENT_PROPERTIES[event]));
  });
}

/** Solo para tests: vuelve al estado inicial del módulo. */
export function __resetAnalyticsForTests(): void {
  initialized = false;
  currentUser = null;
}
