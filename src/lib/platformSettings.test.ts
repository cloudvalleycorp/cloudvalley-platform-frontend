import { describe, expect, it } from "vitest";
import { buildAiGlobalPayload, buildPilotPayload, buildSeatSettingsPayload, isPayloadError, parseIntInRange } from "@/lib/platformSettings";
import { daysUntilPlanEnd, planExpiryAlert } from "@/lib/plans";

describe("parseIntInRange", () => {
  it("vacío es null; fuera de rango o no entero es NaN", () => {
    expect(parseIntInRange("", [1, 12])).toBeNull();
    expect(parseIntInRange("3", [1, 12])).toBe(3);
    expect(Number.isNaN(parseIntInRange("13", [1, 12]))).toBe(true);
    expect(Number.isNaN(parseIntInRange("0", [1, 12]))).toBe(true);
    expect(Number.isNaN(parseIntInRange("2.5", [1, 12]))).toBe(true);
    expect(Number.isNaN(parseIntInRange("-1", [0, 12]))).toBe(true);
  });
});

describe("payloads de ajustes globales", () => {
  it("período mínimo: 1 a 12 y manda solo min_months y reason", () => {
    expect(buildSeatSettingsPayload("6", "motivo largo ok")).toEqual({ action: "set_seat_settings", min_months: 6, reason: "motivo largo ok" });
    expect(isPayloadError(buildSeatSettingsPayload("0", "x"))).toBe(true);
    expect(isPayloadError(buildSeatSettingsPayload("", "x"))).toBe(true);
  });

  it("válvula: manda solo lo escrito; pide al menos un valor", () => {
    expect(buildPilotPayload({ total: "30", linkUses: "" }, "motivo largo ok")).toEqual({ action: "set_pilot_settings", max_fund_connection_cap_total: 30, reason: "motivo largo ok" });
    expect(buildPilotPayload({ total: "0", linkUses: "50" }, "motivo largo ok")).toMatchObject({ max_fund_connection_cap_total: 0, max_link_uses: 50 });
    expect(isPayloadError(buildPilotPayload({ total: "", linkUses: "" }, "x"))).toBe(true);
    expect(isPayloadError(buildPilotPayload({ total: "1000001", linkUses: "" }, "x"))).toBe(true);
    expect(isPayloadError(buildPilotPayload({ total: "", linkUses: "0" }, "x"))).toBe(true);
  });

  it("tope global de IA: enforce obligatorio y números opcionales", () => {
    expect(isPayloadError(buildAiGlobalPayload({ enforce: "", cap: "", cost: "" }, "x"))).toBe(true);
    expect(buildAiGlobalPayload({ enforce: "off", cap: "", cost: "" }, "motivo largo ok")).toEqual({ action: "set_ai_global", enforce: false, reason: "motivo largo ok" });
    expect(buildAiGlobalPayload({ enforce: "on", cap: "5000", cost: "20" }, "motivo largo ok")).toEqual({
      action: "set_ai_global", enforce: true, monthly_cap_usd_cents: 5000, usd_per_credit_micro: 20, reason: "motivo largo ok",
    });
    expect(isPayloadError(buildAiGlobalPayload({ enforce: "on", cap: "5000", cost: "0" }, "x"))).toBe(true);
  });
});

describe("vencimiento del plan del fondo (calculado en el cliente, UTC)", () => {
  const now = new Date("2026-11-21T23:30:00Z");
  it("cuenta días enteros hasta el último día de vigencia", () => {
    expect(daysUntilPlanEnd("2026-11-21", now)).toBe(0);
    expect(daysUntilPlanEnd("2026-11-22", now)).toBe(1);
    expect(daysUntilPlanEnd("2026-11-20", now)).toBe(-1);
    expect(daysUntilPlanEnd(null, now)).toBeNull();
    expect(daysUntilPlanEnd("basura", now)).toBeNull();
  });
  it("marca por vencer solo por debajo de 30 días y vencido si ya pasó", () => {
    expect(planExpiryAlert("2026-12-20", now)).toBe("soon"); // 29 días
    expect(planExpiryAlert("2026-12-21", now)).toBeNull(); // 30 días
    expect(planExpiryAlert("2026-11-21", now)).toBe("soon"); // vence hoy
    expect(planExpiryAlert("2026-11-20", now)).toBe("expired");
    expect(planExpiryAlert(null, now)).toBeNull();
  });
});
