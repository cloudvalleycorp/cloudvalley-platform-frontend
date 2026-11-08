import { describe, it, expect, vi, afterEach } from "vitest";
import { parseMemberPermissions, updateMemberPermissions, NOT_YOURS_MESSAGE } from "./memberPermissions";

const reply = (status: number, body: unknown) => vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());

describe("memberPermissions", () => {
  it("parsea solo booleanos estrictos", () => {
    expect(parseMemberPermissions({ member_permissions: { edit_values: true, publish: false } })).toEqual({ edit_values: true, publish: false });
    expect(parseMemberPermissions({ member_permissions: { edit_values: "true", publish: false } })).toBeNull();
    expect(parseMemberPermissions({})).toBeNull();
    expect(parseMemberPermissions(null)).toBeNull();
  });

  it("guarda con company_id y solo la clave que cambió, y devuelve lo que confirma el servidor", async () => {
    const f = reply(200, { company_id: "c1", member_permissions: { edit_values: true, publish: false }, changed: true, audit_id: "a" });
    vi.stubGlobal("fetch", f);
    const r = await updateMemberPermissions("c1", { edit_values: true });
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ company_id: "c1", edit_values: true });
    expect(r).toEqual({ ok: true, permissions: { edit_values: true, publish: false } });
  });

  it("403 dice que lo gestiona quien administra la startup", async () => {
    vi.stubGlobal("fetch", reply(403, { error: "forbidden" }));
    expect(await updateMemberPermissions("c1", { publish: true })).toMatchObject({ ok: false, status: 403, message: NOT_YOURS_MESSAGE });
  });

  it("503, 400 y red caída son errores con mensaje; 401 marca sesión vencida", async () => {
    vi.stubGlobal("fetch", reply(503, {}));
    expect(await updateMemberPermissions("c1", { publish: true })).toMatchObject({ ok: false, status: 503 });
    vi.stubGlobal("fetch", reply(400, { error: "invalid_request" }));
    expect(await updateMemberPermissions("c1", { publish: true })).toMatchObject({ ok: false, status: 400 });
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("x"))));
    expect(await updateMemberPermissions("c1", { publish: true })).toMatchObject({ ok: false, status: 0 });
    vi.stubGlobal("fetch", reply(401, {}));
    expect(await updateMemberPermissions("c1", { publish: true })).toMatchObject({ ok: false, unauthorized: true });
  });

  it("un 200 sin permisos confirmados no se da por guardado", async () => {
    vi.stubGlobal("fetch", reply(200, { company_id: "c1" }));
    expect(await updateMemberPermissions("c1", { publish: true })).toMatchObject({ ok: false });
  });
});
