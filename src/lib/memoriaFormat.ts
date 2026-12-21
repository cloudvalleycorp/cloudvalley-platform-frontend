import { memoriaText } from "@/lib/memoriaText";

// Presentación de la memoria (docs/flows/memoria.md v9, sección 7): texto de terceros seguro y fechas.

// Caracteres de control y de dirección: U+0000 a U+001F salvo salto de línea, U+007F a U+009F, U+200E, U+200F, U+202A a U+202E y U+2066 a U+2069.
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069\uE000\uE001]/g;

/** Texto de tercero listo para mostrar: los caracteres de control y de dirección se ven como "�". Cualquier valor que no sea texto queda vacío. */
export function safeText(value: unknown): string {
  return typeof value === "string" ? value.replace(UNSAFE, "�") : "";
}

/** Igual que `safeText`, pero devuelve `null` si queda vacío (para decidir si se dibuja). */
export function safeOrNull(value: unknown): string | null {
  const t = safeText(value);
  return t.trim() ? t : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Fecha larga en es-AR ("3 de octubre de 2026"). Una fecha sin hora (AAAA-MM-DD) se lee en UTC para que no se corra un día.
 * Todavía no existe el formato "de la organización" en el repo: se usa este y queda anotado en el backlog.
 */
export function formatMemoryDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric", ...(DAY.test(iso) ? { timeZone: "UTC" } : {}) });
}

/** Días enteros que faltan hasta `iso` (redondeo hacia arriba). `null` si no hay fecha válida; 0 o menos si ya venció. */
export function daysUntil(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return t <= now ? 0 : Math.ceil((t - now) / 86_400_000);
}

export function isExpired(iso: string | null | undefined, now: number = Date.now()): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return !Number.isNaN(t) && t <= now;
}

/** Acción desconocida: "Propuesta" (textos en `memoriaText`). */
export const actionLabel = (accion: string): string => memoriaText.action_labels[accion] ?? memoriaText.action_unknown;
/** Tipo desconocido: "Otro". */
export const typeLabel = (tipo: string): string => memoriaText.type_labels[tipo] ?? memoriaText.type_unknown;

/** Fecha y hora larga en es-AR ("3 de octubre de 2026, 14:30"). `null` si no hay fecha válida. */
export function formatMemoryDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("es-AR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

/** Fecha relativa para "Último uso": hoy, ayer, hace N días (hasta 30) y después la fecha larga. `null` si no hay fecha válida. */
export function formatRelativeDay(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const days = Math.floor((now - t) / 86_400_000);
  if (days < 1) return "hoy";
  if (days === 1) return "ayer";
  if (days <= 30) return `hace ${days} días`;
  return formatMemoryDate(iso);
}
