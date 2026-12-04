import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_RETRY, fetchSession } from "./sessionFetch";

const reply = (status: number) => new Response("{}", { status });

describe("fetchSession", () => {
  const original = SESSION_RETRY.delaysMs;
  beforeEach(() => {
    SESSION_RETRY.delaysMs = [0, 0];
  });
  afterEach(() => {
    SESSION_RETRY.delaysMs = original;
    vi.restoreAllMocks();
  });

  it.each([502, 503, 504])("un %s pasajero se reintenta y devuelve la respuesta buena", async (status) => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply(status)).mockResolvedValueOnce(reply(200));
    expect((await fetchSession("/s")).status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("un corte de red se reintenta", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("sin red")).mockResolvedValueOnce(reply(200));
    expect((await fetchSession("/s")).status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("si el fallo persiste, entrega la última respuesta tras agotar los intentos", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply(503));
    expect((await fetchSession("/s")).status).toBe(503);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("si la red nunca vuelve, propaga el error", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("sin red"));
    await expect(fetchSession("/s")).rejects.toThrow("sin red");
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it.each([200, 401, 403, 500])("un %s no se reintenta", async (status) => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(status));
    expect((await fetchSession("/s")).status).toBe(status);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("envía la cookie de sesión", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(200));
    await fetchSession("/s");
    expect(spy).toHaveBeenCalledWith("/s", { credentials: "include" });
  });
});
