import { describe, it, expect, vi, afterEach } from "vitest";
import { analyzeWorkbook } from "./workbookAnalysis";
import { readWorkbook, readWorkbookErrorFor } from "./workbookIngest";
import { PREMIUM_LOCKED_MESSAGE } from "./features";

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

afterEach(() => vi.unstubAllGlobals());

describe("premium en el flujo de planillas", () => {
  it("analyze-workbook 403 ai_feature_locked llega con el código estable, no con la frase", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json(403, { error: PREMIUM_LOCKED_MESSAGE, code: "ai_feature_locked", feature: "sheets_ai", message: PREMIUM_LOCKED_MESSAGE })));
    await expect(analyzeWorkbook({ company_id: "c1" } as never)).rejects.toMatchObject({ status: 403, code: "ai_feature_locked", retryable: false });
  });

  it("feature_check_failed (503) es reintentable", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json(503, { error: "x", code: "feature_check_failed", message: "No pudimos verificar tu plan." })));
    await expect(analyzeWorkbook({ company_id: "c1" } as never)).rejects.toMatchObject({ code: "feature_check_failed", retryable: true });
  });

  it("read-workbook 403 premium no dice 'solo el dueño'", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json(403, { code: "ai_feature_locked", message: PREMIUM_LOCKED_MESSAGE })));
    const err = await readWorkbook({ company_id: "c1", upload_id: "u" } as never).catch((e) => e);
    expect(err.code).toBe("ai_feature_locked");
    expect(err.message).toBe(PREMIUM_LOCKED_MESSAGE);
  });

  it("un 403 sin código sigue siendo 'solo el dueño'", () => {
    expect(readWorkbookErrorFor(403, null, null).code).toBe("forbidden");
    expect(readWorkbookErrorFor(503, null, "feature_check_failed")).toMatchObject({ code: "feature_check_failed", retryable: true });
  });
});
