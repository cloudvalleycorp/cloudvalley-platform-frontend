/**
 * URL que viene del servidor y se usa como enlace (sitio web, LinkedIn): solo se acepta si empieza con
 * http:// o https:// y se puede leer como URL. Cualquier otra cosa (javascript:, data:, //, sin esquema) da null
 * y el enlace no se renderiza. Devuelve el texto recortado, sin reescribirlo.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  if (!/^https?:\/\//i.test(t)) return null;
  try {
    const u = new URL(t);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname) return null;
  } catch {
    return null;
  }
  return t;
}

/** Abre en otra pestaña una URL del servidor (firmada o de descarga), solo si es http(s) y sin darle acceso a esta ventana. */
export function openExternalUrl(value: string | null | undefined): boolean {
  const url = safeHttpUrl(value);
  if (!url) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

/** URL de autorización de Google que manda el servidor: solo se navega si es exactamente https://accounts.google.com/. */
export function safeGoogleAuthUrl(value: string | null | undefined): string | null {
  const url = safeHttpUrl(value);
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.hostname !== "accounts.google.com" || u.username || u.password || (u.port && u.port !== "443")) return null;
  } catch {
    return null;
  }
  return url;
}

/** Enlace a una planilla de Google a partir de su id (el id viene del servidor: se codifica para que no altere la ruta). */
export function googleSheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`;
}
