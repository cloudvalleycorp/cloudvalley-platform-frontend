import { describe, it, expect } from "vitest";
import { isPremiumLocked, isFeatureCheckFailed } from "./features";

describe("features", () => {
  it("reconoce el bloqueo premium del servidor", () => {
    expect(isPremiumLocked(403, { code: "ai_feature_locked", feature: "sheets_ai" })).toBe(true);
    expect(isPremiumLocked(400, { code: "ai_feature_locked", source_disabled: true })).toBe(true);
  });
  it("un 403 común o un 503 no son premium", () => {
    expect(isPremiumLocked(403, { error: "forbidden" })).toBe(false);
    expect(isPremiumLocked(503, { code: "feature_check_failed" })).toBe(false);
    expect(isPremiumLocked(403, null)).toBe(false);
  });
  it("feature_check_failed es reintentable y distinto de premium", () => {
    expect(isFeatureCheckFailed(503, { code: "feature_check_failed" })).toBe(true);
    expect(isFeatureCheckFailed(403, { code: "ai_feature_locked" })).toBe(false);
  });
});

describe("interruptor de planillas (ADR-0072, D170)", () => {
  it("la interfaz de planillas queda oculta por defecto", async () => {
    const { SHEETS_VISIBLE } = await import("./features");
    expect(SHEETS_VISIBLE).toBe(false);
  });
});
