// Navegación interna: destino posterior al login (?next=) validado como ruta interna.
import { clearInviteParams } from "@/hooks/useInviteParams";
import { showSessionRedirectBlockedToast } from "@/lib/sessionRedirectToast";

export const NEXT_KEY = "cv_next";

/** Coincidencia estricta con la pantalla de login: "/login" o "/login/...", nunca un prefijo suelto como "/loginx". */
function isLoginPath(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/login/");
}

// Caracteres de control (incluye tab y saltos de línea, que el navegador ignora dentro de una URL) y espacios.
function hasControlOrSpace(text: string): boolean {
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c <= 0x20 || (c >= 0x7f && c <= 0x9f)) return true;
  }
  return false;
}

/**
 * Devuelve la ruta si es interna; si no, null. Rechaza: vacío, lo que no empieza con una sola "/", "\",
 * caracteres de control o espacios en cualquier parte, /login, y una ruta que decodificada (solo la parte antes
 * de ? o #) empieza con "//" o trae "\" o caracteres de control (por ejemplo "/%2F/x.com").
 */
export function safeInternalPath(path: string | null | undefined): string | null {
  if (!path) return null;
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || hasControlOrSpace(path)) return null;
  const pathOnly = path.split(/[?#]/, 1)[0];
  if (isLoginPath(pathOnly)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathOnly);
  } catch {
    return null;
  }
  if (decoded.startsWith("//") || decoded.includes("\\") || hasControlOrSpace(decoded)) return null;
  return path;
}

/** Un 401 lleva a login conservando el destino; `next` solo se manda si es una ruta interna. */
export function loginUrlWithNext(path: string): string {
  const internal = safeInternalPath(path);
  if (!internal) return "/login";
  // Los tokens de invitación no viajan en ?next= (regla 10).
  const clean = safeInternalPath(stripSensitiveParams(internal, ["invite", "code", "token"]));
  return clean ? `/login?next=${encodeURIComponent(clean)}` : "/login";
}

/** Marca de un solo intento: ya se redirigió a /login hace poco desde esta ruta (AUD-581). */
export const SESSION_REDIRECT_KEY = "cv_session_redirect_at";
export const SESSION_REDIRECT_WINDOW_MS = 10_000;
export const SESSION_REDIRECT_BLOCKED_MESSAGE = "No pudimos validar tu sesión. Prueba de nuevo en unos minutos.";

// AUD-584: con varios 401 simultáneos solo la primera llamada navega. Vive hasta que la página se recarga.
let redirecting = false;

/** Solo para pruebas: reinicia la marca de módulo (en producción la reinicia la recarga de la página). */
export function resetLoginRedirectState(): void {
  redirecting = false;
}

/**
 * Borra el marcador de un solo intento. Se limpia solo por tiempo (10 s) o al ser reemplazado por otro redirect; no hay
 * una llamada en AuthContext (fuera de alcance de AUD-581): un reingreso legítimo por enlace de correo tarda más de 10 s.
 */
export function clearSessionRedirectMarker(): void {
  try {
    sessionStorage.removeItem(SESSION_REDIRECT_KEY);
  } catch {
    // sessionStorage no disponible
  }
}

function recentRedirectFrom(target: string): boolean {
  try {
    const raw = sessionStorage.getItem(SESSION_REDIRECT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { at?: unknown; target?: unknown };
    return typeof parsed.at === "number" && parsed.target === target && Date.now() - parsed.at >= 0 && Date.now() - parsed.at < SESSION_REDIRECT_WINDOW_MS;
  } catch {
    return false;
  }
}

/**
 * Sesión vencida (401): va a login conservando la pantalla actual en ?next=.
 * - AUD-584: una sola navegación por carga de página aunque lleguen varios 401 a la vez.
 * - AUD-581: si hace menos de 10 s ya se redirigió desde esta misma ruta (401 espurio con sesión válida), no recarga
 *   otra vez: muestra un aviso con salida y no hay bucle.
 * - AUD-585: limpia las credenciales de invitación y de unión de sessionStorage (no `cv_next` ni el borrador del Asistente).
 */
export function redirectToLogin(): void {
  // Ya en /login: otra lectura con 401 no debe pisar el ?next= ya fijado.
  if (isLoginPath(window.location.pathname)) return;
  if (redirecting) return;
  redirecting = true;
  // Solo credenciales de invitación. La intención de unirse (cv:membership_intent, cv:pending_membership) se limpia
  // en el cierre de sesión explícito (signOut), no aquí: un 401 antes de NoMembershipScreen no debe perderla.
  clearInviteParams();
  const target = loginUrlWithNext(`${window.location.pathname}${window.location.search}`);
  if (recentRedirectFrom(target)) {
    showSessionRedirectBlockedToast(SESSION_REDIRECT_BLOCKED_MESSAGE, () => {
      clearSessionRedirectMarker();
      window.location.reload();
    });
    return;
  }
  try {
    sessionStorage.setItem(SESSION_REDIRECT_KEY, JSON.stringify({ at: Date.now(), target }));
  } catch {
    // sin sessionStorage no hay marcador: se conserva el comportamiento anterior
  }
  window.location.assign(target);
}

/** Login guarda el destino hasta que el enlace mágico vuelva a la app. */
export function rememberNext(path: string | null | undefined): void {
  const internal = safeInternalPath(path);
  try {
    if (internal) sessionStorage.setItem(NEXT_KEY, internal);
  } catch {
    // sessionStorage no disponible: se vuelve al inicio del rol.
  }
}

export type AppRole = "admin" | "investor" | "user";

/** Inicio de cada rol. */
export function roleHome(role: AppRole): string {
  return role === "admin" ? "/admin" : role === "investor" ? "/overview" : "/dashboard";
}

const ADMIN_PREFIXES = ["/admin"];
const INVESTOR_PREFIXES = ["/overview", "/portfolio", "/companies", "/tasks", "/requisitos", "/analiticas"];
const FOUNDER_PREFIXES = ["/dashboard", "/roadmap", "/metrics", "/growth-tracker"];
// /reporting, /data-room y /plan sirven a founder y fondo (cada página elige su vista): no son exclusivas de founder.

/**
 * Forma comparable de una ruta: React Router coincide sin distinguir mayúsculas, decodifica el path y el navegador resuelve
 * los segmentos "." y "..", así que se compara en minúsculas, decodificada y sin esos segmentos ni barras repetidas.
 */
function normalizePathname(pathname: string): string {
  let p = pathname;
  try {
    p = decodeURIComponent(p);
  } catch {
    // Un escape inválido no se puede normalizar: se compara tal cual (en minúsculas).
  }
  const out: string[] = [];
  for (const seg of p.toLowerCase().split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") out.pop();
    else out.push(seg);
  }
  return `/${out.join("/")}`;
}

function underPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Un destino exclusivo de otro rol no sirve para este rol. Rutas compartidas (/settings, /account, /conexiones, etc.)
 * sirven para todos. La autorización real sigue en el servidor: esto solo evita aterrizar en "rol equivocado".
 */
export function pathAllowedForRole(path: string, role: AppRole): boolean {
  const pathname = normalizePathname(path.split(/[?#]/, 1)[0]);
  if (underPrefix(pathname, ADMIN_PREFIXES)) return role === "admin";
  if (underPrefix(pathname, INVESTOR_PREFIXES)) return role === "investor";
  if (underPrefix(pathname, FOUNDER_PREFIXES)) return role === "user";
  return true;
}

/** Lee y borra el destino guardado. */
export function consumeNext(): string | null {
  try {
    const v = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    return safeInternalPath(v);
  } catch {
    return null;
  }
}

/**
 * Params que nunca van a la analítica: credenciales de invitación (regla 10) y `panel`, que lleva el id de la contraparte
 * (`?panel=fund-<id>`, S-D3).
 */
export const SENSITIVE_URL_PARAMS = ["invite", "code", "token", "invitation_id", "panel"] as const;

/** S-D3: params con ids de documento, tarea o reporte, búsqueda libre o un destino con ids. Solo se quitan para la analítica. */
const ANALYTICS_ID_PARAMS = ["doc", "task", "report", "q", "next"] as const;

/** S-D3: rutas con un id en el path; la analítica recibe la plantilla. El orden importa: primero las más específicas. */
const ID_ROUTE_TEMPLATES: ReadonlyArray<[RegExp, string]> = [
  [/^\/conectar-ia\/[^/]+/, "/conectar-ia/:tx"],
  [/^\/admin\/startup\/[^/]+/, "/admin/startup/:id"],
  [/^\/admin\/funds\/[^/]+/, "/admin/funds/:id"],
  [/^\/funds\/[^/]+/, "/funds/:id"],
  [/^\/companies\/[^/]+/, "/companies/:id"],
  [/^\/portfolio\/[^/]+/, "/portfolio/:id"],
  [/^\/reporting\/[^/]+/, "/reporting/:id"],
  [/^\/metrics\/[^/]+/, "/metrics/:id"],
];

/** Reemplaza el id de una ruta conocida por `:id` (lo que sigue al id, si hubiera, también se descarta). */
export function templatePath(pathname: string): string {
  for (const [pattern, template] of ID_ROUTE_TEMPLATES) {
    if (pattern.test(pathname)) return template;
  }
  return pathname;
}

/**
 * URL que se manda a Vercel Analytics (S-D3): ruta como plantilla, sin params sensibles ni con ids, sin hash.
 * Una URL no parseable se reduce a su ruta como plantilla.
 */
export function analyticsUrl(url: string): string {
  const base = "http://local.invalid";
  try {
    const u = new URL(url, base);
    for (const k of [...SENSITIVE_URL_PARAMS, ...ANALYTICS_ID_PARAMS]) u.searchParams.delete(k);
    const query = u.searchParams.toString();
    const rel = `${templatePath(u.pathname)}${query ? `?${query}` : ""}`;
    return u.origin === base ? rel : `${u.origin}${rel}`;
  } catch {
    return templatePath(url.split(/[?#]/, 1)[0]);
  }
}

/**
 * Rutas que no van a la analítica en absoluto (spec 8.3, T-2 y 6.1): `/invitacion-fondo` y `/r` llevan el token (de la invitación o del
 * enlace de registro) en el fragmento hasta que la página lo quita, y la visita misma no debe salir hacia terceros.
 */
const ANALYTICS_EXCLUDED_PATHS = ["/invitacion-fondo", "/r"] as const;

function analyticsExcluded(url: string): boolean {
  let pathname: string;
  try {
    pathname = new URL(url, "http://local.invalid").pathname;
  } catch {
    pathname = url.split(/[?#]/, 1)[0];
  }
  const p = pathname.replace(/\/+$/, "").toLowerCase();
  return ANALYTICS_EXCLUDED_PATHS.some((x) => p === x);
}

/** `beforeSend` de Vercel Analytics: descarta las rutas excluidas y normaliza el resto con `analyticsUrl`. */
export function analyticsBeforeSend<E extends { url: string }>(event: E): E | null {
  if (analyticsExcluded(event.url)) return null;
  return { ...event, url: analyticsUrl(event.url) };
}

/** Quita de una URL los params sensibles (para la analítica). Una URL no parseable se devuelve sin query. */
export function stripSensitiveParams(url: string, params: readonly string[] = SENSITIVE_URL_PARAMS): string {
  try {
    const u = new URL(url, "http://local.invalid");
    for (const k of params) u.searchParams.delete(k);
    const query = u.searchParams.toString();
    const rel = `${u.pathname}${query ? `?${query}` : ""}${u.hash}`;
    return /^https?:\/\/local\.invalid/.test(u.origin) || u.origin === "http://local.invalid" ? rel : `${u.origin}${rel}`;
  } catch {
    return url.split("?")[0];
  }
}

/** Pantallas desde las que se llega a la ficha de una startup, con el nombre que lleva el "Volver a". */
const ORIGIN_LABELS: ReadonlyArray<[string, string]> = [
  ["/overview", "al Resumen"],
  ["/portfolio", "al portfolio"],
  ["/reporting", "Reporting"],
  ["/tasks", "Tareas"],
  ["/data-room", "Data Room"],
  ["/conexiones", "Conexiones"],
];

/** `state` para un enlace hacia la ficha: la ruta interna de la pantalla actual (con sus filtros en la URL). */
export function originState(loc: { pathname: string; search?: string }): { from: string } | undefined {
  const from = safeInternalPath(`${loc.pathname}${loc.search ?? ""}`);
  return from ? { from } : undefined;
}

/**
 * Destino y texto del "Volver" de la ficha. Sin origen válido (enlace pegado, recarga, pestaña nueva) o de una pantalla
 * que no está en la lista, cae al portfolio. `from` viene de location.state, así que se revalida como ruta interna.
 */
export function backTargetFromState(state: unknown): { to: string; label: string } {
  const fallback = { to: "/portfolio", label: "Volver al portfolio" };
  const from = state && typeof state === "object" ? (state as { from?: unknown }).from : undefined;
  if (typeof from !== "string") return fallback;
  const safe = safeInternalPath(from);
  if (!safe) return fallback;
  const pathname = normalizePathname(safe.split(/[?#]/, 1)[0]);
  const hit = ORIGIN_LABELS.find(([p]) => pathname === p);
  return hit ? { to: safe, label: `Volver ${hit[1].startsWith("al ") ? "" : "a "}${hit[1]}` } : fallback;
}
