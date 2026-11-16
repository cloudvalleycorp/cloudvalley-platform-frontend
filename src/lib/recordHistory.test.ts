import { afterEach, describe, expect, it, vi } from "vitest";
import { getRecordHistory, undoRecordChange, formatWhen, RecordHistoryError } from "@/lib/recordHistory";

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.restoreAllMocks());

describe("getRecordHistory", () => {
  it("pide el historial con company_id y record_id y devuelve las entradas en el orden del servidor", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      json(200, {
        history: [
          { audit_id: "a2", action: "update", at: "2026-10-30T12:00:00Z", by_user_id: "u1", reason: null, previous_value: 1000, new_value: 1200 },
          { audit_id: "a1", action: "delete", at: "2026-10-29T12:00:00Z", by_user_id: null, reason: "error", previous_value: 900, new_value: null },
        ],
      }),
    );
    const out = await getRecordHistory("c 1", "r1");
    const [url, init] = spy.mock.calls[0];
    expect(String(url)).toContain("/list-record-history?company_id=c%201&record_id=r1");
    expect((init as RequestInit).credentials).toBe("include");
    expect(out.map((e) => e.audit_id)).toEqual(["a2", "a1"]);
    expect(out[1].reason).toBe("error");
  });

  it("un 403 lanza un error con status 403", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json(403, {}));
    await expect(getRecordHistory("c", "r")).rejects.toMatchObject({ status: 403 });
  });

  it("sin red lanza un error legible", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fail"));
    await expect(getRecordHistory("c", "r")).rejects.toBeInstanceOf(RecordHistoryError);
  });
});

describe("undoRecordChange", () => {
  it("manda company_id, audit_id y motivo opcional", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() => json(200, { record_id: "r", audit_id: "a", notes: [] }));
    await undoRecordChange("c", "a1", "me equivoqué");
    const [, init] = spy.mock.calls[0];
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ company_id: "c", audit_id: "a1", reason: "me equivoqué" });
  });

  it("un 409 not_latest lanza status 409, code y el texto de recargar", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json(409, { error: "not_latest", message: "Hay un cambio posterior." }));
    const err = await undoRecordChange("c", "a1").catch((e) => e);
    expect(err).toMatchObject({ status: 409, code: "not_latest" });
    expect(err.message).toContain("Este valor cambió después. Recargá para ver el estado actual.");
  });

  it("un 403 lanza status 403 con el mensaje del servidor", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json(403, { error: "forbidden", message: "Solo el dueño." }));
    await expect(undoRecordChange("c", "a1")).rejects.toMatchObject({ status: 403, message: "Solo el dueño." });
  });
});

describe("formatWhen", () => {
  it("usa el huso de la startup: a las 02:00 UTC del 31 en Buenos Aires todavía es 30", () => {
    expect(formatWhen("2026-10-31T02:00:00Z", "America/Argentina/Buenos_Aires")).toBe("30 de octubre de 2026");
  });
  it("con un huso inválido cae al del navegador sin romper", () => {
    expect(formatWhen("2026-10-31T12:00:00Z", "No/Existe")).toContain("2026");
  });
});
