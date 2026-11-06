import { afterEach, describe, expect, it, vi } from "vitest";
import { SUBMIT_FINANCIAL_RECORD_URL, SUPPORTED_CURRENCIES, loginUrlWithNext, submitRecordText } from "@/lib/financialData";

function mockFetch(status: number, body: unknown) {
  const f = vi.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body });
  vi.stubGlobal("fetch", f);
  return f;
}
afterEach(() => vi.unstubAllGlobals());

const base = { companyId: "c1", period: "2026-01", inputKey: "cac" };
const ok = { import_log_id: "l", period: "2026-01", rows_processed: 1, rows_rejected: 0, row_errors: [], warnings: [] };

describe("submitRecordText", () => {
  it("manda el monto como texto tal cual y la moneda", async () => {
    const f = mockFetch(200, ok);
    const out = await submitRecordText({ ...base, text: "1.234,56", currency: "USD" });
    expect(out).toEqual({ status: "saved", currencyMissing: false });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(SUBMIT_FINANCIAL_RECORD_URL);
    expect(JSON.parse(init.body)).toEqual({ company_id: "c1", period: "2026-01", currency: "USD", cac: "1.234,56" });
  });
  it("sin moneda no manda currency y avisa que quedó sin moneda", async () => {
    const f = mockFetch(200, { ...ok, warnings: [{ field: "cac", reason: "currency_missing" }] });
    const out = await submitRecordText({ ...base, text: "500", currency: null });
    expect(JSON.parse(f.mock.calls[0][1].body)).not.toHaveProperty("currency");
    expect(out).toEqual({ status: "saved", currencyMissing: true });
  });
  it("ambiguous devuelve las dos lecturas y no cuenta como guardado", async () => {
    mockFetch(200, { ...ok, rows_processed: 0, rows_rejected: 1, row_errors: [{ field: "cac", reason: "ambiguous", candidates: ["1.234", "1234"] }] });
    expect(await submitRecordText({ ...base, text: "1.234", currency: "USD" })).toEqual({ status: "ambiguous", candidates: ["1.234", "1234"] });
  });
  it("value_exists devuelve el id y el valor existente", async () => {
    mockFetch(200, { ...ok, rows_processed: 0, rows_rejected: 1, row_errors: [{ field: "cac", reason: "value_exists", record_id: "r9", existing_value: 100 }] });
    expect(await submitRecordText({ ...base, text: "200", currency: "USD" })).toEqual({ status: "exists", recordId: "r9", existingValue: 100 });
  });
  it("invalid se dice con palabras, sin el código", async () => {
    mockFetch(200, { ...ok, rows_processed: 0, rows_rejected: 1, row_errors: [{ field: "cac", reason: "invalid" }] });
    const out = await submitRecordText({ ...base, text: "abc", currency: "USD" });
    expect(out.status).toBe("error");
    expect((out as { message: string }).message).not.toMatch(/invalid/);
  });
  it("un 400 muestra el message del servidor, nunca el código", async () => {
    mockFetch(400, { error: "invalid_currency", message: "La moneda no es válida." });
    expect(await submitRecordText({ ...base, text: "5", currency: "XXX" })).toEqual({ status: "error", message: "La moneda no es válida." });
  });
  it("un 403 explica que no tiene permiso", async () => {
    mockFetch(403, {});
    const out = await submitRecordText({ ...base, text: "5", currency: "USD" });
    expect(out.status).toBe("forbidden");
    expect(out).toEqual({ status: "forbidden", message: "No tenés permiso para cargar datos en esta startup." });
  });
  it("un 403 con code manual_form_disabled es la pausa de la carga manual, con su mensaje", async () => {
    mockFetch(403, { error: "forbidden", code: "manual_form_disabled", message: "La carga manual está pausada para tu empresa." });
    expect(await submitRecordText({ ...base, text: "5", currency: "USD" })).toEqual({
      status: "forbidden",
      code: "manual_form_disabled",
      message: "La carga manual está pausada para tu empresa. Hablá con el equipo de soporte.",
    });
  });
  it("la pausa se reconoce por el code, no por el texto", async () => {
    mockFetch(403, { error: "manual_form habilitado", message: "La carga manual está pausada para tu empresa." });
    expect(await submitRecordText({ ...base, text: "5", currency: "USD" })).toEqual({
      status: "forbidden",
      message: "No tenés permiso para cargar datos en esta startup.",
    });
  });
  it("un fallo de red es un error recuperable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("x")));
    expect((await submitRecordText({ ...base, text: "5", currency: "USD" })).status).toBe("error");
  });
  it("un número (resolución de una ambigüedad) viaja como número JSON", async () => {
    const f = mockFetch(200, ok);
    await submitRecordText({ ...base, text: 1.234, currency: "USD" });
    expect(JSON.parse(f.mock.calls[0][1].body).cac).toBe(1.234);
  });
  it("un 200 sin filas procesadas no cuenta como guardado", async () => {
    mockFetch(200, { ...ok, rows_processed: 0 });
    expect((await submitRecordText({ ...base, text: "5", currency: "USD" })).status).toBe("error");
  });
  it("un 401 lleva a login conservando la ruta actual como next", async () => {
    mockFetch(401, {});
    const assign = vi.fn();
    vi.stubGlobal("location", { pathname: "/metrics", search: "?tab=explorer", assign });
    await submitRecordText({ ...base, text: "5", currency: "USD" });
    expect(assign).toHaveBeenCalledWith("/login?next=%2Fmetrics%3Ftab%3Dexplorer");
  });
  it("next solo acepta rutas internas", () => {
    expect(loginUrlWithNext("//evil.com")).toBe("/login");
    expect(loginUrlWithNext("https://evil.com")).toBe("/login");
    expect(loginUrlWithNext("/data-room")).toBe("/login?next=%2Fdata-room");
  });
  it("las monedas soportadas son las del servidor", () => {
    expect([...SUPPORTED_CURRENCIES]).toEqual(["USD", "ARS", "EUR", "BRL", "CLP", "UYU", "MXN", "COP", "PEN", "GBP", "CAD", "BOB", "PYG"]);
  });
});
