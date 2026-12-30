import { describe, expect, it } from "vitest";
import { SIGNUP_ERRORS, grantSummary } from "@/lib/adminSignup";

describe("AUD-552: resumen del plan concedido por un enlace", () => {
  it("un fondo sin tope no imprime un signo de pregunta", () => {
    const text = grantSummary({ seat_quota: 2, valid_until: "2027-03-05" }, "fund")!;
    expect(text).not.toContain("?");
    expect(text).toContain("tope de startups sin dato");
    expect(text).toContain("hasta el 5 de marzo de 2027");
  });
  it("sin vigencia no deja una coma colgante", () => {
    expect(grantSummary({ plan: "basic" }, "startup")).toBe("Basic");
    expect(grantSummary({ plan: "premium", duration_months: 1, ai_credits: 50 }, "startup")).toBe("Premium, 1 mes, 50 consultas de IA");
  });
  it("la fecha sale formateada, no como ISO crudo", () => {
    expect(grantSummary({ plan: "basic", valid_until: "2027-03-05" }, "startup")).not.toContain("2027-03-05");
  });
  it("el error de solo lectura no usa jerga interna", () => {
    expect(SIGNUP_ERRORS.read_only_not_enforced).not.toMatch(/backend/i);
  });
});
