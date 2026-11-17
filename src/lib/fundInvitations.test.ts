import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INVITATION_SUPPORT_MESSAGE,
  INVITATION_UNAVAILABLE_MESSAGE,
  MANAGE_FUND_INVITATIONS_URL,
  FUND_INVITATION_URL,
  createFundInvitations,
  listFundInvitations,
  previewFundInvitation,
  redeemFundInvitation,
  resendFundInvitation,
  revokeFundInvitation,
} from "@/lib/fundInvitations";

const TOKEN = "T".repeat(43);

function reply(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("fundInvitations", () => {
  it("mapea 404 invitation_unavailable al mensaje único", async () => {
    fetchMock.mockImplementation(() => reply(404, { error: "x", code: "invitation_unavailable" }));
    const p = await previewFundInvitation(TOKEN);
    const r = await redeemFundInvitation({ token: TOKEN, startupName: "Acme", fullName: "Ana Gómez" });
    expect(p.ok).toBe(false);
    expect(r.ok).toBe(false);
    if (!p.ok && !r.ok) {
      expect(p.code).toBe("invitation_unavailable");
      expect(p.message).toBe(INVITATION_UNAVAILABLE_MESSAGE);
      expect(r.message).toBe(INVITATION_UNAVAILABLE_MESSAGE);
    }
  });

  it("redeem y preview usan POST con JSON", async () => {
    fetchMock.mockImplementation(() => reply(200, {}));
    await previewFundInvitation(TOKEN);
    await redeemFundInvitation({ token: TOKEN, startupName: " Acme ", fullName: "Ana" });
    const [pu, pi] = fetchMock.mock.calls[0];
    expect(pu).toBe(FUND_INVITATION_URL);
    expect(pi.method).toBe("POST");
    expect(pi.credentials).toBe("include");
    expect(pi.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(pi.body)).toEqual({ action: "preview", token: TOKEN });
    const [, ri] = fetchMock.mock.calls[1];
    expect(ri.method).toBe("POST");
    expect(JSON.parse(ri.body)).toEqual({ action: "redeem", token: TOKEN, startup_name: " Acme ", full_name: "Ana" });
  });

  it("el token no viaja en la URL ni en los logs", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    fetchMock.mockImplementation(() => reply(404, { code: "invitation_unavailable" }));
    await previewFundInvitation(TOKEN);
    await redeemFundInvitation({ token: TOKEN, startupName: "A", fullName: "B" });
    fetchMock.mockImplementation(() => Promise.reject(new Error(`boom ${TOKEN}`)));
    const failed = await previewFundInvitation(TOKEN);
    for (const [url] of fetchMock.mock.calls) expect(String(url)).not.toContain(TOKEN);
    expect(JSON.stringify(failed)).not.toContain(TOKEN);
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(TOKEN);
    spies.forEach((s) => s.mockRestore());
  });

  it("create envía acción y correos y devuelve resultados y warnings", async () => {
    fetchMock.mockImplementation(() =>
      reply(200, { results: [{ email: "a@b.co", status: "sent", invitation_id: "i1" }], warnings: { slots: { free: 0, pending: 3 } } }),
    );
    const r = await createFundInvitations(["a@b.co"]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(MANAGE_FUND_INVITATIONS_URL);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({ action: "create", emails: ["a@b.co"] });
    expect(r.ok && r.data.results[0].status).toBe("sent");
    expect(r.ok && r.data.warnings?.slots).toEqual({ free: 0, pending: 3 });
  });

  it("create mapea códigos estables del servidor", async () => {
    for (const code of ["owner_required", "too_many_emails", "invitations_disabled", "fund_not_ready", "plan_expired", "rate_limited"]) {
      fetchMock.mockImplementation(() => reply(code === "rate_limited" ? 429 : 409, { code, error: "x" }));
      const r = await createFundInvitations(["a@b.co"]);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.code).toBe(code);
        expect(r.message.length).toBeGreaterThan(10);
        expect(r.message).not.toMatch(/[!¡—–]/);
      }
    }
  });

  it("list arma la query con status, limit y after", async () => {
    fetchMock.mockImplementation(() => reply(200, { invitations: [], next_cursor: null, summary: {}, quota: {} }));
    const r = await listFundInvitations({ status: "pending", limit: 20, after: "abc" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`${MANAGE_FUND_INVITATIONS_URL}?status=pending&limit=20&after=abc`);
    expect(init.credentials).toBe("include");
    expect(init.method).toBeUndefined();
    expect(r.ok && r.data.next_cursor).toBeNull();
  });

  it("resend expone retry_after_seconds en 429", async () => {
    fetchMock.mockImplementation(() => reply(429, { code: "resend_cooldown", retry_after_seconds: 42 }));
    const r = await resendFundInvitation("i1");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: "resend", invitation_id: "i1" });
    expect(!r.ok && r.code).toBe("resend_cooldown");
    expect(!r.ok && r.retryAfterSeconds).toBe(42);
  });

  it("revoke envía reason_code y nota", async () => {
    fetchMock.mockImplementation(() => reply(200, { ok: true }));
    await revokeFundInvitation("i1", "other", "nota");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: "revoke", invitation_id: "i1", reason_code: "other", note: "nota" });
    await revokeFundInvitation("i1", "wrong_email");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ action: "revoke", invitation_id: "i1", reason_code: "wrong_email" });
  });

  it("falla de red devuelve status 0 con mensaje", async () => {
    fetchMock.mockImplementation(() => Promise.reject(new TypeError("fail")));
    const r = await resendFundInvitation("i1");
    expect(!r.ok && r.status).toBe(0);
  });

  it("redeem 409 startup_name_taken tiene mensaje propio", async () => {
    fetchMock.mockImplementation(() => reply(409, { code: "startup_name_taken" }));
    const r = await redeemFundInvitation({ token: TOKEN, startupName: "A", fullName: "B" });
    expect(!r.ok && r.code).toBe("startup_name_taken");
    expect(!r.ok && r.message).not.toBe(INVITATION_UNAVAILABLE_MESSAGE);
  });

  it("los textos de la pagina coinciden con el spec 8.2", async () => {
    expect(INVITATION_UNAVAILABLE_MESSAGE).toBe("No pudimos abrir esta invitación. Escríbele a quien te la envió.");
    expect(INVITATION_SUPPORT_MESSAGE).toBe("Si necesitas ayuda, escribe a team@cloudvalley.vc.");
    expect(INVITATION_UNAVAILABLE_MESSAGE).not.toMatch(/pídele al fondo|invitación nueva/i);
    const expected: Record<string, [number, string]> = {
      startup_name_taken: [409, "Ya existe una startup con ese nombre. Prueba con otro."],
      rate_limited: [429, "Hiciste demasiados intentos. Vuelve a intentarlo en unos minutos."],
      temporarily_unavailable: [503, "No pudimos completar la operación ahora. Vuelve a intentarlo."],
    };
    for (const [code, [status, text]] of Object.entries(expected)) {
      fetchMock.mockImplementation(() => reply(status, { code }));
      const r = await redeemFundInvitation({ token: TOKEN, startupName: "A", fullName: "B" });
      expect(!r.ok && r.message).toBe(text);
    }
  });
});
