import { afterEach, describe, expect, it, vi } from "vitest";
import { CAPTCHA_CONFIG_URL, loadCaptchaConfig, readCaptchaOutcome, siteKeyFor } from "@/lib/captchaChallenge";

afterEach(() => vi.restoreAllMocks());
const answer = (status: number, body: unknown) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe("readCaptchaOutcome (D117)", () => {
  it("captcha_failed (400) y verification_unavailable (503)", () => {
    expect(readCaptchaOutcome(400, { code: "captcha_failed" })).toEqual({ kind: "failed" });
    expect(readCaptchaOutcome(503, { code: "verification_unavailable" })).toEqual({ kind: "unavailable" });
  });
  it.each([
    [400, { error: "Email inválido" }],
    [400, { code: "captcha_required" }],
    [429, { code: "captcha_failed" }],
    [500, { code: "verification_unavailable" }],
    [503, { code: "temporarily_unavailable" }],
    [400, null],
    [0, undefined],
  ])("%s %j no es del desafío", (status, body) => {
    expect(readCaptchaOutcome(status, body)).toEqual({ kind: "none" });
  });
});

describe("loadCaptchaConfig / siteKeyFor", () => {
  it("lee el GET público sin credenciales", async () => {
    const f = answer(200, { login_required: true, accept_invite_required: false, site_key: " 0x4k " });
    const cfg = await loadCaptchaConfig();
    expect(cfg).toEqual({ login: true, acceptInvite: false, siteKey: "0x4k" });
    expect(f).toHaveBeenCalledWith(CAPTCHA_CONFIG_URL, { method: "GET", credentials: "omit" });
    expect(siteKeyFor(cfg, "login")).toBe("0x4k");
    expect(siteKeyFor(cfg, "accept_invite")).toBeNull();
  });
  it("sin clave, apagado o con forma inesperada no se exige nada", async () => {
    answer(200, { login_required: true, accept_invite_required: true, site_key: null });
    expect(siteKeyFor(await loadCaptchaConfig(), "login")).toBeNull();
    answer(200, { login_required: "si" });
    expect(await loadCaptchaConfig()).toBeNull();
    answer(503, { code: "temporarily_unavailable" });
    expect(await loadCaptchaConfig()).toBeNull();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("red"));
    expect(await loadCaptchaConfig()).toBeNull();
  });
});
