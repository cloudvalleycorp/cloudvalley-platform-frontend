// Navegación interna: destino posterior al login (?next=) validado como ruta interna.

const NEXT_KEY = "cv_next";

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
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || hasControlOrSpace(path) || path.startsWith("/login")) return null;
  const pathOnly = path.split(/[?#]/, 1)[0];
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

/** Sesión vencida (401): va a login conservando la pantalla actual en ?next=. */
export function redirectToLogin(): void {
  window.location.assign(loginUrlWithNext(`${window.location.pathname}${window.location.search}`));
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

/** Params que son credenciales de invitación: nunca van a la analítica (regla 10). */
export const SENSITIVE_URL_PARAMS = ["invite", "code", "token", "invitation_id"] as const;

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
