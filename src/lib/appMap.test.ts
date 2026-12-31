import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// public/app-map.json lo lee el backend publicado: el Asistente responde "dónde y cómo se hace" con esto.
// Si cambia una ruta, una pestaña o un rótulo, esta prueba obliga a actualizar el mapa.

type Entry = {
  id: string; task: string; path: string[]; route: string; roles: string[];
  condition: string | null; requires_member_permission: string | null; steps: string[]; notes: string[];
};

const root = resolve(__dirname, "../..");
const raw = readFileSync(join(root, "public/app-map.json"), "utf-8");
const map = JSON.parse(raw) as { version: number; entries: Entry[] };

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = join(dir, d.name);
    if (d.isDirectory()) return d.name === "test" ? [] : sources(full);
    return /\.tsx?$/.test(d.name) && !/\.test\.|DesignSystem|PdfPreview/.test(d.name) ? [full] : [];
  });
const read = (path: string) => readFileSync(join(root, path), "utf-8");
const allSource = sources(join(root, "src")).map((f) => readFileSync(f, "utf-8")).join("\n");
const appRoutes = [...read("src/App.tsx").matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);

/** Rutas sin entrada propia, cada una con su motivo. */
const EXCLUDED_ROUTES: Record<string, string> = {
  "/": "redirige según el rol",
  "/login": "se ve sin sesión, donde no hay Asistente",
  "/invitacion-fondo": "enlace de correo, sin sesión",
  "/r": "enlace de registro, sin sesión",
  "*": "página no encontrada",
  "/design-system": "solo desarrollo",
  "/analiticas": "redirección vieja",
  "/portfolio/:company_id": "redirección vieja",
  "/admin/organizations": "redirección vieja",
  "/account": "alias de Configuración",
  "/settings": "cubierta por /settings?block=",
  "/settings/memoria": "alias de /settings?block=memory",
  "/growth-tracker/sheets": "planillas retiradas",
  "/metrics/:metricId": "detalle: se llega desde Valores",
  "/reporting/:reportId": "detalle: se llega desde Reporting",
  "/companies/:company_id": "detalle: se llega desde Portfolio",
  "/funds/:fund_id": "detalle: se llega desde Conexiones",
  "/admin/startup/:id": "detalle: se llega desde Startups",
  "/admin/funds/:id": "detalle: se llega desde Fondos",
  "/conectar-ia/:txId": "se llega desde la IA, no desde el menú",
};

/** Bloques y pestañas sin entrada, con motivo. */
const EXCLUDED_BLOCKS: Record<string, string> = {
  "/settings?block=integrations": "cubierto por /settings/conexiones-ia",
  "/settings?block=ai-connections": "cubierto por /settings/conexiones-ia",
};

const pathnameOf = (route: string) => route.split("?")[0];
const blocksOf = (file: string, constant: string) => {
  const list = new RegExp(`const ${constant} = \\[([^\\]]+)\\]`).exec(read(file));
  expect(list, constant).not.toBeNull();
  return [...list![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
};
const VERB = /^(Ve a|Toca|Abre|Escribe|Elige|Activa o desactiva|Marca) (.+)$/;

describe("public/app-map.json", () => {
  it("respeta el esquema y los topes del lector del backend", () => {
    expect(map.version).toBe(1);
    expect(map.entries.length).toBeLessThanOrEqual(400);
    expect(Buffer.byteLength(raw)).toBeLessThanOrEqual(384 * 1024);
    expect(new Set(map.entries.map((e) => e.id)).size).toBe(map.entries.length);
    for (const e of map.entries) {
      expect(Object.keys(e)).toEqual(["id", "task", "path", "route", "roles", "condition", "requires_member_permission", "steps", "notes"]);
      expect(e.id).toMatch(/^[a-z][a-z0-9_]*$/);
      for (const list of [e.path, e.steps, e.notes]) expect(list.length, e.id).toBeLessThanOrEqual(8);
      for (const text of [e.task, e.condition ?? "x", ...e.path, ...e.steps, ...e.notes]) expect(text.length).toBeLessThanOrEqual(120);
      expect(e.roles.length).toBeGreaterThan(0);
      for (const r of e.roles) expect(["admin", "founder_owner", "founder_member", "fund_owner", "fund_member"]).toContain(r);
      if (e.route.startsWith("/admin")) expect(e.roles).toEqual(["admin"]);
      expect([null, "edit_values", "publish"]).toContain(e.requires_member_permission);
    }
    expect(raw).not.toMatch(/planilla|—/i);
  });

  it("cada rótulo de path y de steps existe en el código", () => {
    for (const e of map.entries) {
      for (const label of e.path) expect(allSource.includes(label), `${e.id}: "${label}"`).toBe(true);
      for (const step of e.steps) {
        const m = VERB.exec(step);
        expect(m && allSource.includes(m[2]), `${e.id}: "${step}"`).toBe(true);
      }
    }
  });

  it("cada ruta existe en App.tsx y toda ruta tiene entrada o exclusión con motivo", () => {
    for (const e of map.entries) expect(appRoutes, `${e.id}: ${e.route}`).toContain(pathnameOf(e.route));
    const covered = new Set(map.entries.map((e) => pathnameOf(e.route)));
    expect(appRoutes.filter((r) => !covered.has(r) && !EXCLUDED_ROUTES[r])).toEqual([]);
  });

  it("cada bloque con ancla de una pantalla tiene entrada o exclusión con motivo", () => {
    const expected = [
      ...blocksOf("src/pages/AdminPlansPage.tsx", "PLAN_BLOCKS").map((b) => `/admin/plans?block=${b}`),
      ...blocksOf("src/pages/Connections.tsx", "CONNECTION_BLOCKS").map((b) => `/conexiones?block=${b}`),
      ...blocksOf("src/pages/Settings.tsx", "SETTINGS_BLOCKS").map((b) => `/settings?block=${b}`),
    ];
    const covered = new Set(map.entries.map((e) => e.route));
    expect(expected.filter((r) => !covered.has(r) && !EXCLUDED_BLOCKS[r])).toEqual([]);
  });

  it("cada pestaña visible aparece en el camino de alguna tarea", () => {
    const files = ["src/pages/Settings.tsx", "src/pages/DataRoom.tsx", "src/pages/AdminPlansPage.tsx", "src/pages/InvestorCompany.tsx"];
    const labels = files.flatMap((f) => [
      ...[...read(f).matchAll(/<TabsTrigger[^>]*>\s*([^<{]+?)\s*<\/TabsTrigger>/g)].map((m) => m[1]),
      ...[...read(f).matchAll(/\{ (?:key|value): "[a-z-]+", label: "([^"]+)"/g)].map((m) => m[1]),
    ]);
    const inPaths = new Set(map.entries.flatMap((e) => e.path));
    expect(labels.length).toBeGreaterThan(8);
    expect(labels.filter((l) => !inPaths.has(l))).toEqual([]);
  });
});
