import { describe, expect, it } from "vitest";
import { analyticsUrl, SENSITIVE_URL_PARAMS } from "./navigation";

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
