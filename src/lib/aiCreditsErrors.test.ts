import { afterEach, describe, expect, it, vi } from "vitest";
import { agentFailureFromResponse } from "@/lib/agentProposal";
import { analyzeWorkbook, WorkbookApiError } from "@/lib/workbookAnalysis";
import { aiCreditFailureFromBody, creditAudience, isWorkbookCreditCode } from "@/lib/aiCredits";

const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.restoreAllMocks());

describe("Asistente: errores de consultas de IA (D99)", () => {
  it("credits_exhausted (403) no es 'sin permiso': explica la renovación y la salida del rol", async () => {
    const f = await agentFailureFromResponse(res(403, { error: "x", code: "credits_exhausted" }), { confirming: false, audience: "owner" });
    expect(f.message).toMatch(/Ya usaste tus consultas de IA de este mes\. Se renuevan el día 1\./);
    expect(f.message).not.toMatch(/permiso|créditos|cupo/);
    expect(f.kind).toBe("forbidden");
  });

  it("el miembro y el fondo reciben su propia salida, sin cifras", async () => {
    const m = await agentFailureFromResponse(res(403, { code: "credits_exhausted" }), { confirming: false, audience: creditAudience("user", false) });
    expect(m.message).toMatch(/Lo gestiona el dueño de la startup/);
    const f = await agentFailureFromResponse(res(403, { code: "credits_exhausted" }), { confirming: false, audience: creditAudience("investor", true) });
    // D191: el fondo no ve salida de ampliación; un solo texto de tope agotado.
    expect(f.message).toBe("Se acabaron tus consultas de este mes. Se renuevan el día 1.");
    expect(m.message + f.message).not.toMatch(/\d{2,}/);
  });

  it("ai_credits_not_configured dice solo que el Asistente no está disponible", async () => {
    const f = await agentFailureFromResponse(res(403, { code: "ai_credits_not_configured" }), { confirming: false, audience: "owner" });
    expect(f.message).toBe("La IA no está disponible en tu cuenta por ahora. Escríbenos a team@cloudvalley.vc.");
    expect(f.message).not.toMatch(/configurad|créditos|cupo/);
  });

  it("ai_credits_check_failed (503) es reintentable", async () => {
    const f = await agentFailureFromResponse(res(503, { code: "ai_credits_check_failed" }), { confirming: false, audience: "owner" });
    expect(f.kind).toBe("retry");
    expect(f.message).toMatch(/Inténtalo de nuevo en unos segundos/);
  });

  it("ai_credits_account_unresolved: el admin debe seleccionar una startup", async () => {
    const f = await agentFailureFromResponse(res(403, { code: "ai_credits_account_unresolved" }), { confirming: false, audience: "admin" });
    expect(f.message).toBe("Para usar el Asistente, primero selecciona una startup.");
  });

  it("un 403 común sigue siendo sin permiso", async () => {
    const f = await agentFailureFromResponse(res(403, { error: "forbidden" }), { confirming: false });
    expect(f.kind).toBe("forbidden");
  });
});

describe("Planillas: consultas de IA", () => {
  it("un 403 credits_exhausted de analyze-workbook se explica por código", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(res(403, { error: "x", message: "x", code: "credits_exhausted" }));
    const err = (await analyzeWorkbook({ company_id: "c1" } as never).catch((e) => e)) as WorkbookApiError;
    expect(err).toBeInstanceOf(WorkbookApiError);
    expect(err.code).toBe("credits_exhausted");
    expect(err.message).toMatch(/Se renuevan el día 1/);
  });

  it("S-D5: la salida del aviso depende del rol de quien analiza, no se fija la del dueño", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => res(403, { code: "credits_exhausted" }));
    const member = (await analyzeWorkbook({ company_id: "c1" } as never, undefined, "member").catch((e) => e)) as WorkbookApiError;
    expect(member.message).toContain("Lo gestiona el dueño de la startup.");
    expect(member.message).not.toContain("team@cloudvalley.vc");
    const admin = (await analyzeWorkbook({ company_id: "c1" } as never, undefined, "admin").catch((e) => e)) as WorkbookApiError;
    expect(admin.message).toContain("Ajustes de la plataforma");
    const owner = (await analyzeWorkbook({ company_id: "c1" } as never, undefined, "owner").catch((e) => e)) as WorkbookApiError;
    expect(owner.message).toContain("team@cloudvalley.vc");
    // Sin rol conocido no se promete la salida del dueño.
    const unknown = (await analyzeWorkbook({ company_id: "c1" } as never).catch((e) => e)) as WorkbookApiError;
    expect(unknown.message).not.toContain("team@cloudvalley.vc");
  });

  it("un 503 ai_credits_check_failed es reintentable", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(res(503, { code: "ai_credits_check_failed" }));
    const err = (await analyzeWorkbook({ company_id: "c1" } as never).catch((e) => e)) as WorkbookApiError;
    expect(err.code).toBe("ai_credits_check_failed");
    expect(err.retryable).toBe(true);
  });

  it("los códigos de ai.status de analyze-workbook se reconocen", () => {
    expect(isWorkbookCreditCode("ai_credits_exhausted")).toBe(true);
    expect(isWorkbookCreditCode("ai_credits_unavailable")).toBe(true);
    expect(isWorkbookCreditCode("timeout")).toBe(false);
    expect(aiCreditFailureFromBody({ code: "otra_cosa" }, "owner")).toBeNull();
  });
});
