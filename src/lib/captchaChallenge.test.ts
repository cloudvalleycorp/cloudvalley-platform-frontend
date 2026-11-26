import { describe, expect, it } from "vitest";
import { readCaptchaOutcome } from "@/lib/captchaChallenge";

describe("readCaptchaOutcome (D117)", () => {
  it("captcha_required con clave: exige el widget", () => {
    expect(readCaptchaOutcome(400, { code: "captcha_required", turnstile_site_key: " 0x4abc " })).toEqual({ kind: "required", siteKey: "0x4abc" });
  });
  it("captcha_required sin clave utilizable se trata como verificación no disponible, no como bloqueo mudo", () => {
    expect(readCaptchaOutcome(400, { code: "captcha_required" })).toEqual({ kind: "unavailable" });
    expect(readCaptchaOutcome(400, { code: "captcha_required", turnstile_site_key: "  " })).toEqual({ kind: "unavailable" });
  });
  it("lee `error` como alias de `code` (request-magic-link responde {error})", () => {
    expect(readCaptchaOutcome(400, { error: "captcha_failed" })).toEqual({ kind: "failed" });
  });
  it("503 verification_unavailable", () => {
    expect(readCaptchaOutcome(503, { code: "verification_unavailable" })).toEqual({ kind: "unavailable" });
  });
  it.each([
    [400, { error: "Email inválido" }],
    [429, { code: "captcha_failed" }],
    [500, { code: "verification_unavailable" }],
    [503, { code: "temporarily_unavailable" }],
    [400, null],
    [0, undefined],
  ])("%s %j no es del desafío", (status, body) => {
    expect(readCaptchaOutcome(status, body)).toEqual({ kind: "none" });
  });
});
