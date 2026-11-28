import { describe, it, expect, vi, afterEach } from "vitest";
import { submitRecordText } from "./financialData";

afterEach(() => vi.unstubAllGlobals());

describe("submit-record: currency_required (D65)", () => {
  it("el 400 currency_required se muestra como 'Elige la moneda de este valor'", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: "currency_required", code: "currency_required", fields: ["cac"], message: "x" }), { status: 400 }))));
    const out = await submitRecordText({ companyId: "c1", period: "2026-10", inputKey: "cac", text: "5", currency: null });
    expect(out).toEqual({ status: "error", message: "Elige la moneda de este valor", code: "currency_required" });
  });
});
