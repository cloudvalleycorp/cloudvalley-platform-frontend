import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { analyticsBeforeSend, analyticsUrl, SENSITIVE_URL_PARAMS } from "./navigation";

// S-D3: la analítica de Vercel recibe la ruta como plantilla, sin ids de fondos, startups, reportes ni paneles.
const ID = "f9Zk2Lq7Xw";
const ORIGIN = "https://platform.cloudvalley.vc";

describe("analyticsUrl (S-D3)", () => {
  it.each([
    [`/funds/${ID}`, "/funds/:id"],
    [`/companies/${ID}`, "/companies/:id"],
    [`/admin/startup/${ID}`, "/admin/startup/:id"],
    [`/admin/funds/${ID}`, "/admin/funds/:id"],
    [`/portfolio/${ID}`, "/portfolio/:id"],
    [`/reporting/${ID}`, "/reporting/:id"],
    [`/metrics/${ID}`, "/metrics/:id"],
  ])("normaliza %s a %s", (path, template) => {
    const out = analyticsUrl(`${ORIGIN}${path}`);
    expect(out).toBe(`${ORIGIN}${template}`);
    expect(out).not.toContain(ID);
  });

  it("no toca las rutas sin id", () => {
    expect(analyticsUrl(`${ORIGIN}/admin/funds`)).toBe(`${ORIGIN}/admin/funds`);
    expect(analyticsUrl(`${ORIGIN}/portfolio?mode=compare`)).toBe(`${ORIGIN}/portfolio?mode=compare`);
    expect(analyticsUrl(`${ORIGIN}/reporting`)).toBe(`${ORIGIN}/reporting`);
  });

  it("quita el panel (lleva el id de la contraparte) y los tokens de invitación", () => {
    const out = analyticsUrl(`${ORIGIN}/conexiones?panel=fondo-${ID}&tab=fondos`);
    expect(out).toBe(`${ORIGIN}/conexiones?tab=fondos`);
    expect(out).not.toContain(ID);
    expect(analyticsUrl(`${ORIGIN}/onboarding?code=ZZ`)).toBe(`${ORIGIN}/onboarding`);
  });

  it("quita los params con ids de documento, tarea o reporte, la búsqueda libre y el destino", () => {
    const out = analyticsUrl(`${ORIGIN}/companies/${ID}?doc=${ID}&task=${ID}&report=${ID}&q=texto&next=/funds/${ID}&tab=metricas`);
    expect(out).toBe(`${ORIGIN}/companies/:id?tab=metricas`);
    expect(out).not.toContain(ID);
  });

  it("panel está entre los params sensibles", () => {
    expect(SENSITIVE_URL_PARAMS).toContain("panel");
  });

  it("una ruta relativa también se normaliza", () => {
    expect(analyticsUrl(`/funds/${ID}?panel=x`)).toBe("/funds/:id");
  });
});

describe("analyticsBeforeSend: invitación del fondo (spec 8.3, T-2)", () => {
  const SECRET = "Ab_9-".repeat(8) + "xyz";

  it("el token nunca se envía a analítica", () => {
    for (const url of [
      `${ORIGIN}/invitacion-fondo#token=${SECRET}`,
      `${ORIGIN}/invitacion-fondo`,
      `${ORIGIN}/invitacion-fondo/`,
      `${ORIGIN}/invitacion-fondo?x=1#token=${SECRET}`,
      `/invitacion-fondo#token=${SECRET}`,
    ]) {
      expect(analyticsBeforeSend({ type: "pageview", url })).toBeNull();
      expect(analyticsBeforeSend({ type: "event", url })).toBeNull();
    }
  });

  it("el enlace de registro /r tampoco va a analítica (el token viaja en el fragmento)", () => {
    for (const url of [`${ORIGIN}/r#k=${SECRET}`, `${ORIGIN}/r`, `${ORIGIN}/r/`, `/r#k=${SECRET}`]) {
      expect(analyticsBeforeSend({ type: "pageview", url })).toBeNull();
    }
    expect(analyticsBeforeSend({ type: "pageview", url: `${ORIGIN}/roadmap` })).not.toBeNull();
  });

  it("las demás rutas pasan normalizadas y sin fragmento", () => {
    const out = analyticsBeforeSend({ type: "pageview", url: `${ORIGIN}/funds/${ID}#token=${SECRET}` });
    expect(out).toEqual({ type: "pageview", url: `${ORIGIN}/funds/:id` });
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("una ruta parecida no se excluye por error", () => {
    expect(analyticsBeforeSend({ type: "pageview", url: `${ORIGIN}/invitations` })).not.toBeNull();
  });

  it("App usa analyticsBeforeSend y registra la ruta pública", () => {
    const app = readFileSync(join(__dirname, "..", "App.tsx"), "utf8");
    expect(app).toContain("beforeSend={analyticsBeforeSend}");
    expect(app).toMatch(/path="\/invitacion-fondo"/);
    expect(app).toMatch(/path="\/r"/);
  });
});
