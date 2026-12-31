import { afterEach, describe, expect, it, vi } from "vitest";
import { isFundOnboardingSkipped, isOnboardingSkipped, markFundOnboardingSkipped, markOnboardingSkipped } from "@/lib/onboardingState";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("onboardingState", () => {
  it("guarda en localStorage con las claves de siempre", () => {
    markFundOnboardingSkipped("fa");
    markOnboardingSkipped("ca");
    expect(localStorage.getItem("cv_onboarding_skipped_fund:fa")).toBe("1");
    expect(localStorage.getItem("cv_onboarding_skipped:ca")).toBe("1");
    expect(isFundOnboardingSkipped("fa")).toBe(true);
    expect(isOnboardingSkipped("ca")).toBe(true);
    expect(isFundOnboardingSkipped("otro")).toBe(false);
  });

  it("H5: si localStorage lanza al escribir, lo recuerda en memoria durante la sesión", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceeded");
    });
    expect(isFundOnboardingSkipped("fb")).toBe(false);
    markFundOnboardingSkipped("fb");
    expect(isFundOnboardingSkipped("fb")).toBe(true);
    expect(isOnboardingSkipped("fb")).toBe(false);
  });
});
