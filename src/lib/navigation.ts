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
