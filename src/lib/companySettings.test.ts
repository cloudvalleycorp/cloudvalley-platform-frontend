import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompanySettingsError, getCompanySettings, saveCompanySettings } from "./companySettings";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("companySettings", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("get: pide con company_id y credenciales, y devuelve sin updated_at", async () => {
    fetchMock.mockResolvedValue(
      json(200, { configured: true, number_format: "en", timezone: "America/Argentina/Buenos_Aires", updated_at: "2026-10-30" }),
    );
    const s = await getCompanySettings("c 1");
    expect(fetchMock.mock.calls[0][0]).toContain("/get-company-settings?company_id=c%201");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: "include" });
    expect(s).toEqual({ configured: true, number_format: "en", timezone: "America/Argentina/Buenos_Aires", base_currency: null, missing: [] });
  });

  it("get: sin documento no inventa valores por defecto", async () => {
    fetchMock.mockResolvedValue(json(200, { configured: false, number_format: null, timezone: null, updated_at: null }));
    expect(await getCompanySettings("c1")).toEqual({ configured: false, number_format: null, timezone: null, base_currency: null, missing: [] });
  });

  it("get: lee missing del servidor (se pide configuración con missing.length > 0, no con configured)", async () => {
    fetchMock.mockResolvedValue(json(200, { configured: true, number_format: "es", timezone: null, base_currency: null, missing: ["timezone", "base_currency"] }));
    const s = await getCompanySettings("c1");
    expect(s.configured).toBe(true);
    expect(s.missing).toEqual(["timezone", "base_currency"]);
  });

  it("get: lee la moneda base (D75)", async () => {
    fetchMock.mockResolvedValue(json(200, { configured: true, number_format: "es", timezone: "UTC", base_currency: "ARS" }));
    expect((await getCompanySettings("c1")).base_currency).toBe("ARS");
  });

  it("save: manda solo los campos del patch", async () => {
    fetchMock.mockResolvedValue(json(200, { configured: true, number_format: "es", timezone: null, updated_at: "x" }));
    const s = await saveCompanySettings("c1", { number_format: "es" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/set-company-settings");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({ company_id: "c1", number_format: "es" });
    expect(s.number_format).toBe("es");
  });

  it("un 403 con code plan_read_only es solo lectura, no falta de permiso de dueño", async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: "forbidden", code: "plan_read_only" }));
    await expect(saveCompanySettings("c1", { timezone: "UTC" })).rejects.toMatchObject({
      status: 403,
      code: "plan_read_only",
      message: "Tu startup está en solo lectura.",
    });
  });

  it("403 y 400 traen status y mensaje claro", async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: "forbidden", message: "x" }));
    await expect(saveCompanySettings("c1", { timezone: "UTC" })).rejects.toMatchObject({
      status: 403,
      message: "Solo el dueño de la startup puede cambiar esta configuración.",
    });
    fetchMock.mockResolvedValueOnce(json(400, { error: "invalid_settings", message: "timezone inválido", field: "timezone" }));
    const err = await saveCompanySettings("c1", { timezone: "Marte" }).catch((e) => e);
    expect(err).toBeInstanceOf(CompanySettingsError);
    expect(err.status).toBe(400);
    expect(err.field).toBe("timezone");
  });

  it("error de red se propaga como error sin status", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const err = await getCompanySettings("c1").catch((e) => e);
    expect(err).toBeInstanceOf(CompanySettingsError);
    expect(err.status).toBeNull();
  });

  it("get: con la conexión colgada corta a los 8 s y falla como error de red; el guardado no lleva tope", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          }),
      );
      const pending = getCompanySettings("c1").catch((e) => e);
      await vi.advanceTimersByTimeAsync(7999);
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const err = await pending;
      expect(err).toBeInstanceOf(CompanySettingsError);
      expect(err.status).toBeNull();
      expect(err.message).toMatch(/tardó demasiado/);

      fetchMock.mockReset();
      fetchMock.mockResolvedValue(json(200, { configured: true, number_format: "es" }));
      await saveCompanySettings("c1", { number_format: "es" });
      expect(fetchMock.mock.calls[0][1].signal).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("401 lleva a login conservando el destino en ?next=", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { pathname: "/metrics", search: "?tab=explorer", assign });
    fetchMock.mockResolvedValue(json(401, { error: "unauthorized" }));
    await expect(getCompanySettings("c1")).rejects.toMatchObject({ status: 401 });
    expect(assign).toHaveBeenCalledWith("/login?next=%2Fmetrics%3Ftab%3Dexplorer");
  });
});

describe("saveFailure: un solo mensaje para las tres pantallas", () => {
  it("403 sin code, términos, solo lectura, huso inválido y resto", async () => {
    const { saveFailure } = await import("@/lib/companySettings");
    expect(saveFailure({ status: 403 }).msg).toBe("Solo el dueño de la startup puede cambiar esta configuración.");
    expect(saveFailure({ status: 403, code: "request_not_allowed" }).msg).toBe("Solo el dueño de la startup puede cambiar esta configuración.");
    expect(saveFailure({ status: 403, code: "terms_acceptance_required" }).msg).toBeNull();
    expect(saveFailure({ status: 403, code: "plan_read_only" })).toEqual({ msg: "Tu startup está en solo lectura.", code: "plan_read_only" });
    expect(saveFailure({ status: 400, field: "timezone" }).msg).toBe("El huso horario no es válido. Elígelo de la lista.");
    expect(saveFailure({ status: null, message: "crudo" }).msg).toBe("No pudimos guardar la configuración. Prueba de nuevo.");
  });

  it("AUD-503: un 400 usa el mensaje propio del campo y un 401 dice que la sesión terminó", async () => {
    const { saveFailure } = await import("@/lib/companySettings");
    expect(saveFailure({ status: 400, field: "base_currency", message: "TEXTO_CRUDO" }).msg).toBe("La moneda base no es válida.");
    expect(saveFailure({ status: 400, message: "TEXTO_CRUDO" }).msg).not.toContain("TEXTO_CRUDO");
    expect(saveFailure({ status: 401 }).msg).toBe("Tu sesión terminó. Inicia sesión de nuevo.");
  });
});
