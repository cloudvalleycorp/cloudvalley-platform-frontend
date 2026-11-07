// Navegación interna: destino posterior al login (?next=) validado como ruta interna.

const NEXT_KEY = "cv_next";

/** Devuelve la ruta si es interna (empieza con una sola "/", sin "\" ni /login); si no, null. */
export function safeInternalPath(path: string | null | undefined): string | null {
  if (!path) return null;
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.startsWith("/login")) return null;
  return path;
}

/** Un 401 lleva a login conservando el destino; `next` solo se manda si es una ruta interna. */
export function loginUrlWithNext(path: string): string {
  const internal = safeInternalPath(path);
  return internal ? `/login?next=${encodeURIComponent(internal)}` : "/login";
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
export function stripSensitiveParams(url: string): string {
  try {
    const u = new URL(url, "http://local.invalid");
    for (const k of SENSITIVE_URL_PARAMS) u.searchParams.delete(k);
    const query = u.searchParams.toString();
    const rel = `${u.pathname}${query ? `?${query}` : ""}${u.hash}`;
    return /^https?:\/\/local\.invalid/.test(u.origin) || u.origin === "http://local.invalid" ? rel : `${u.origin}${rel}`;
  } catch {
    return url.split("?")[0];
  }
}
