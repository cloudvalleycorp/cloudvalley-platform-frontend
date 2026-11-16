import { describe, expect, it } from "vitest";
import { premiumInterestSubject, startupPlanSubject } from "@/lib/plans";
import { connectionFailureMessage, type ConnectionFailure } from "@/lib/connections";

describe("asunto del correo de Tu plan", () => {
  it("no deja saltos de línea ni caracteres de control del nombre", () => {
    const subject = startupPlanSubject("Acme\r\nBcc: x@y.z\u0007");
    expect(Array.from(subject).some((ch) => (ch.codePointAt(0) ?? 0) < 32 || ch.codePointAt(0) === 127)).toBe(false);
    expect(subject.startsWith("Tu plan: Acme")).toBe(true);
  });
  it("limita el largo y cae a un nombre genérico si queda vacío", () => {
    expect(startupPlanSubject("x".repeat(500)).length).toBeLessThanOrEqual("Tu plan: ".length + 120);
    expect(startupPlanSubject("\r\n")).toBe("Tu plan: mi startup");
    expect(startupPlanSubject(null)).toBe("Tu plan: mi startup");
  });
});

describe("asunto de la consulta sobre Premium", () => {
  it("usa el prefijo acordado y filtra controles C1 y bidi", () => {
    expect(premiumInterestSubject("Acme")).toBe("Consulta sobre Premium: Acme");
    const s = premiumInterestSubject("Ac\u0085me\u202Eevil\u2066x\u200B");
    expect(/[\p{Cc}\p{Cf}]/u.test(s)).toBe(false);
    expect(premiumInterestSubject("\u202E\u0085")).toBe("Consulta sobre Premium: mi startup");
  });
  it("corta por puntos de código sin partir pares sustitutos", () => {
    const s = startupPlanSubject("\u{1F600}".repeat(200));
    expect(Array.from(s.slice("Tu plan: ".length)).length).toBe(120);
    expect(/[\ud800-\udbff](?![\udc00-\udfff])/.test(s)).toBe(false);
  });
});

describe("mensajes de conexión sin código", () => {
  const failure = { status: 400, message: "tope 10 alcanzado en el fondo" } as unknown as ConnectionFailure;
  it("la startup nunca ve el texto libre del servidor", () => {
    expect(connectionFailureMessage(failure, "startup")).not.toContain("tope 10");
  });
  it("el fondo y el admin sí lo ven", () => {
    expect(connectionFailureMessage(failure, "fund")).toContain("tope 10");
  });
});
