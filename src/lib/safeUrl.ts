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
