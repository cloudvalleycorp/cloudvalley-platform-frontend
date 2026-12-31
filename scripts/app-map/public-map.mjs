// Guía del Asistente: fuentes en app-map/ (compartido, startup, fondo, admin). Lo publicado (public/app-map.json) es
// compartido + startup + fondo y NUNCA lleva nada de admin: la parte de admin viaja solo en el backend
// (shared/app_map_admin.json, copia de app-map/admin.json).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PUBLIC_SOURCES = ["shared", "startup", "fund"];
export const PUBLISHED_PATH = "public/app-map.json";

const ADMIN_TEXT = /\badmin(istrador(es|a|as)?)?\b|\/admin/i;

export const readSource = (root, name) => JSON.parse(readFileSync(join(root, "app-map", `${name}.json`), "utf-8")).entries;

/** Motivos por los que un mapa publicado revelaría algo de admin. Vacío = se puede publicar. */
export function adminLeaks(map, adminEntries = []) {
  const ids = new Set(adminEntries.map((e) => e.id));
  const tasks = new Set(adminEntries.map((e) => e.task));
  return map.entries
    .filter((e) => e.roles.includes("admin") || ids.has(e.id) || tasks.has(e.task) || ADMIN_TEXT.test(JSON.stringify(e)))
    .map((e) => e.id);
}

/** Texto exacto de public/app-map.json a partir de las fuentes. Falla si algo de admin se coló. */
export function buildPublicMap(root) {
  const map = { version: 1, entries: PUBLIC_SOURCES.flatMap((name) => readSource(root, name)) };
  const leaks = adminLeaks(map, readSource(root, "admin"));
  if (leaks.length) throw new Error(`app-map: entradas de admin en lo publicado: ${leaks.join(", ")}`);
  return `${JSON.stringify(map, null, 1)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(fileURLToPath(import.meta.url), "../../..");
  writeFileSync(join(root, PUBLISHED_PATH), buildPublicMap(root));
}
