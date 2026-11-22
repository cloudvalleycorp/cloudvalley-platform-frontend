import { afterEach, describe, expect, it, vi } from "vitest";
import { API_BASE_URL } from "@/lib/apiConfig";
import { getReadOnlyState, installReadOnlyFetchGuard, isReadOnlyNow, resetReadOnly, setPlanAccess } from "@/lib/readOnly";

afterEach(() => resetReadOnly());

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("guardia de fetch del 403 plan_read_only", () => {
  it("marca el solo lectura, abre el aviso y devuelve la respuesta intacta (el cuerpo sigue legible)", async () => {
    const target = { fetch: vi.fn(async () => json(403, { error: "Tu startup está en solo lectura.", code: "plan_read_only" })) } as unknown as { fetch: typeof fetch };
    installReadOnlyFetchGuard(target);
    const res = await target.fetch(`${API_BASE_URL}/upsert-metric`, { method: "POST" });
    await flush();
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("plan_read_only");
    expect(getReadOnlyState().blockedByServer).toBe(true);
    expect(getReadOnlyState().noticeOpen).toBe(true);
    expect(isReadOnlyNow()).toBe(true);
  });

  it("un 403 de otro motivo, un 200 o un host ajeno no lo activan", async () => {
    const calls = [json(403, { code: "owner_required" }), json(200, { code: "plan_read_only" }), json(403, { code: "plan_read_only" })];
    const target = { fetch: vi.fn(async () => calls.shift() as Response) } as unknown as { fetch: typeof fetch };
    installReadOnlyFetchGuard(target);
    await target.fetch(`${API_BASE_URL}/x`);
    await target.fetch(`${API_BASE_URL}/x`);
    await target.fetch("https://otro-host.example/x");
    await flush();
    expect(getReadOnlyState().blockedByServer).toBe(false);
  });

  it("un 403 sin cuerpo JSON no rompe nada", async () => {
    const target = { fetch: vi.fn(async () => new Response("no es json", { status: 403 })) } as unknown as { fetch: typeof fetch };
    installReadOnlyFetchGuard(target);
    const res = await target.fetch(`${API_BASE_URL}/x`);
    await flush();
    expect(res.status).toBe(403);
    expect(getReadOnlyState().blockedByServer).toBe(false);
  });

  it("instalarlo dos veces no lo envuelve dos veces", async () => {
    const base = vi.fn(async () => json(200, {}));
    const target = { fetch: base } as unknown as { fetch: typeof fetch };
    installReadOnlyFetchGuard(target);
    const once = target.fetch;
    installReadOnlyFetchGuard(target);
    expect(target.fetch).toBe(once);
    await target.fetch(`${API_BASE_URL}/x`);
    expect(base).toHaveBeenCalledTimes(1);
  });
});

describe("almacén de solo lectura", () => {
  it("access=read_only de get-plan activa el estado; access=active lo levanta incluso tras un 403 previo", () => {
    setPlanAccess("read_only", "plan_expired");
    expect(isReadOnlyNow()).toBe(true);
    expect(getReadOnlyState().reason).toBe("plan_expired");
    setPlanAccess("active");
    expect(isReadOnlyNow()).toBe(false);
  });

  it("sin dato de access no se deduce solo lectura", () => {
    setPlanAccess(null);
    expect(isReadOnlyNow()).toBe(false);
  });
});
