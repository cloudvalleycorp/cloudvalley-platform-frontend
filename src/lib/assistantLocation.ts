import { safeInternalPath } from "@/lib/navigation";
import { titleForPath } from "@/lib/routeTitle";

/** Botón "Abrir {nombre}" de una respuesta de ubicación. Solo rutas internas de una pantalla conocida; si no, no hay botón. */
export function assistantLocation(route: unknown, screen?: unknown): { to: string; name: string } | null {
  if (typeof route !== "string" || !safeInternalPath(route)) return null;
  const url = new URL(route, window.location.origin);
  if (url.origin !== window.location.origin) return null;
  const title = titleForPath(url.pathname, url.search).split(" | ")[0];
  if (title === "No encontrada" || title === "CloudValley") return null;
  const name = title.replace(/^Admin: (.)/, (_m, first: string) => first.toUpperCase());
  const given = typeof screen === "string" && screen.trim().length <= 120 ? screen.trim() : "";
  return { to: `${url.pathname}${url.search}`, name: given || name };
}
