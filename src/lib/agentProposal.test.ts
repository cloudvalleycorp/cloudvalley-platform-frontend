import { describe, expect, it } from "vitest";
import { agentFailureFromResponse, networkFailure, proposalRef, PROPOSAL_UNAVAILABLE_TEXT } from "@/lib/agentProposal";

const res = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("proposalRef", () => {
  it("lee proposal_id y proposal_expires_at del resultado de la herramienta", () => {
    expect(proposalRef({ status: "pending_confirmation", proposal_id: "p1", proposal_expires_at: "2026-11-06T10:00:00Z" })).toEqual({
      id: "p1",
      expiresAt: "2026-11-06T10:00:00Z",
    });
  });
  it("sin proposal_id no hay referencia (cliente viejo o servidor sin M5)", () => {
    expect(proposalRef({ status: "pending_confirmation" })).toBeNull();
    expect(proposalRef({ proposal_id: "  " })).toBeNull();
    expect(proposalRef(undefined)).toBeNull();
  });
});

describe("agentFailureFromResponse", () => {
  it("410, 409 y 404 al confirmar: la propuesta ya no está disponible y no se reintenta", async () => {
    for (const status of [410, 409, 404]) {
      const f = await agentFailureFromResponse(res(status, { error: "vencida" }), { confirming: true });
      expect(f.kind).toBe("proposal_gone");
      expect(f.message).toBe(PROPOSAL_UNAVAILABLE_TEXT);
    }
    expect(PROPOSAL_UNAVAILABLE_TEXT).toBe("Esa propuesta ya no está disponible. Pídele al Asistente que la prepare de nuevo.");
  });

  it("403 explica que solo el dueño de la startup puede confirmar", async () => {
    const f = await agentFailureFromResponse(res(403, { error: "forbidden: x" }), { confirming: true });
    expect(f.kind).toBe("forbidden");
    expect(f.message).toContain("Solo el dueño de la startup puede confirmar");
  });

  it("429 dice cuándo reintentar si el servidor lo informa (Retry-After)", async () => {
    const f = await agentFailureFromResponse(res(429, { error: "Límite" }, { "Retry-After": "120" }), { confirming: false });
    expect(f.kind).toBe("retry");
    expect(f.message).toContain("2 minutos");
  });

  it("429 sin tiempo informado usa el mensaje del servidor", async () => {
    const f = await agentFailureFromResponse(res(429, { error: "Llegaste al límite de uso de hoy." }), { confirming: false });
    expect(f.message).toBe("Llegaste al límite de uso de hoy.");
  });

  it("502 y 503 sin mensaje dan un motivo claro", async () => {
    const f = await agentFailureFromResponse(new Response("no es json", { status: 503 }), { confirming: false });
    expect(f.kind).toBe("retry");
    expect(f.message).toMatch(/no está disponible/);
  });

  it("error de red", () => {
    expect(networkFailure().message).toMatch(/conexión/);
  });

  it("un 404 fuera de una confirmación no es una propuesta vencida", async () => {
    const f = await agentFailureFromResponse(res(404, {}), { confirming: false });
    expect(f.kind).toBe("retry");
  });
});
