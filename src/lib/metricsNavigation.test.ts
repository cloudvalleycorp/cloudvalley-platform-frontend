import { describe, it, expect } from "vitest";
import { isMetricsSectionUnavailable, CONNECT_SHEET_URL, parseMetricsTab } from "./metricsNavigation";

const sp = (q: string) => new URLSearchParams(q);

describe("metricsNavigation: puerta de la primera planilla", () => {
  it("la URL de la puerta abre la pestaña Fuentes con conectar=1", () => {
    const [, query] = CONNECT_SHEET_URL.split("?");
    expect(parseMetricsTab(sp(query))).toBe("sources");
    expect(sp(query).get("conectar")).toBe("1");
  });
  it("sin planillas y sin conectar=1, Fuentes y Salud no están disponibles", () => {
    expect(isMetricsSectionUnavailable("sources", sp("tab=sources"), false)).toBe(true);
    expect(isMetricsSectionUnavailable("health", sp("tab=health"), false)).toBe(true);
  });
  it("con conectar=1 Fuentes se abre, Salud no", () => {
    expect(isMetricsSectionUnavailable("sources", sp("tab=sources&conectar=1"), false)).toBe(false);
    expect(isMetricsSectionUnavailable("health", sp("tab=health&conectar=1"), false)).toBe(true);
  });
  it("con planillas todo está disponible y el resto de pestañas nunca se bloquea", () => {
    expect(isMetricsSectionUnavailable("sources", sp("tab=sources"), true)).toBe(false);
    expect(isMetricsSectionUnavailable("explorer", sp("tab=explorer"), false)).toBe(false);
  });
});
