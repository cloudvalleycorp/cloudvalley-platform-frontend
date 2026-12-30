import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";
import { useMetricRequirementCoverage } from "@/hooks/useMetricRequirementCoverage";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), message: vi.fn() } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const metricDef = { metric_id: "m1", name: "Clientes", category: "revenue", metric_type: "input", input_key: "customers", value_type: "count", active: true };

function setup(overrides: Record<string, { status: number; body?: unknown }> = {}) {
  const defaults: Record<string, { status: number; body: unknown }> = {
    "list-metrics": { status: 200, body: { metrics: [metricDef] } },
    "list-records": { status: 200, body: { records: [], record_ids: {} } },
    "list-metric-privacy": { status: 200, body: { privacy: [{ metric_id: "m1", is_public: false }] } },
    "list-import-log": { status: 200, body: { logs: [] } },
    "submit-record": { status: 200, body: { rows_processed: 1, rows_rejected: 0, row_errors: [] } },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const key = Object.keys(defaults).find((k) => String(url).includes(k)) ?? "list-import-log";
      const r = overrides[key] ?? defaults[key];
      return { ok: r.status < 300, status: r.status, json: async () => r.body ?? {}, clone() { return this; } };
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-01" }), { wrapper });
}

describe("AUD-166: list-metrics fallido no es 'sin métricas'", () => {
  it("500 expone isError y errorStatus", async () => {
    const { result } = setup({ "list-metrics": { status: 500 } });
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 5000 });
    expect(result.current.errorStatus).toBe(500);
  });
  it("401 expone errorStatus 401 para redirigir a login", async () => {
    const { result } = setup({ "list-metrics": { status: 401 } });
    await waitFor(() => expect(result.current.errorStatus).toBe(401));
    expect(result.current.isError).toBe(true);
  });
  it("el historial de cargas fallido se marca como desconocido (logsFailed)", async () => {
    const { result } = setup({ "list-import-log": { status: 500 } });
    await waitFor(() => expect(result.current.logsFailed).toBe(true), { timeout: 5000 });
  });
  it("sin fallos no hay error", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isError).toBe(false);
    expect(result.current.metrics).toHaveLength(1);
  });
});

describe("AUD-170: privacidad fallida no se arma como 'pública'", () => {
  it("si falla la lectura de privacidad la carga falla (no hay mapa vacío que se lea como visible)", async () => {
    const { result } = setup({ "list-metric-privacy": { status: 500 } });
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 5000 });
    expect(result.current.errorStatus).toBe(500);
  });
  it("con privacidad leída respeta lo oculto", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.privacy).toEqual({ m1: false });
  });
});

describe("cobertura de requisitos fallida no es 'sin cobertura'", () => {
  it("expone failed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useMetricRequirementCoverage(), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true), { timeout: 5000 });
  });
});

describe("AUD-241: submitValuesDetailed informa lo rechazado", () => {
  it("lote de 3 con 1 ambiguo: rejected solo trae ese campo y el mensaje va en español, sin claves internas", async () => {
    const defs = ["a", "b", "c"].map((k, i) => ({ ...metricDef, metric_id: `m${i}`, name: `Métrica ${k.toUpperCase()}`, input_key: k }));
    const { result } = setup({
      "list-metrics": { status: 200, body: { metrics: defs } },
      "submit-record": { status: 200, body: { rows_processed: 2, rows_rejected: 1, row_errors: [{ field: "b", reason: "ambiguous", candidates: ["1.5", "1500"] }] } },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let out: { ok: boolean; rejected: string[]; rejectedDetails: { message: string }[] } | undefined;
    await act(async () => {
      out = await result.current.submitValuesDetailed("2026-01", { a: 1, b: 1500, c: 3 });
    });
    expect(out?.ok).toBe(true);
    expect(out?.rejected).toEqual(["b"]);
    // E: el detalle de cada rechazo viaja en el resultado; no hay un aviso por campo.
    expect(toast.error).not.toHaveBeenCalled();
    const msg = out!.rejectedDetails[0].message;
    expect(msg).toContain("Métrica B");
    expect(msg).toContain("sin separador de miles");
    expect(msg).not.toMatch(/ambiguous|b:/);
    let all = true;
    await act(async () => {
      all = await result.current.submitValues("2026-01", { a: 1, b: 1500, c: 3 });
    });
    expect(all).toBe(false);
  });
  it("B: sin filas procesadas y sin errores el valor ya existía igual: cuenta como guardado", async () => {
    const { result } = setup({ "submit-record": { status: 200, body: { rows_processed: 0, rows_rejected: 0, row_errors: [] } } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let out: { ok: boolean; rejected: string[] } | undefined;
    await act(async () => {
      out = await result.current.submitValuesDetailed("2026-01", { customers: 5 });
    });
    expect(out?.rejected).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });
  it("sin filas procesadas y con errores todo queda rechazado", async () => {
    const { result } = setup({ "submit-record": { status: 200, body: { rows_processed: 0, rows_rejected: 1, row_errors: [{ field: "customers", reason: "invalid" }] } } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let out: { rejected: string[]; rejectedDetails: { message: string }[] } | undefined;
    await act(async () => {
      out = await result.current.submitValuesDetailed("2026-01", { customers: 5 });
    });
    expect(out?.rejected).toEqual(["customers"]);
    // D: la validación del servidor no dice "no pudimos leer".
    expect(out?.rejectedDetails[0].message).toContain("no se guardó porque el valor no es válido");
    expect(out?.rejectedDetails[0].message).not.toContain("no pudimos leer");
  });
  it("E: un error de un campo que no se envió no genera aviso", async () => {
    const { result } = setup({ "submit-record": { status: 200, body: { rows_processed: 1, rows_rejected: 1, row_errors: [{ field: "otro", reason: "invalid" }] } } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let out: { rejected: string[]; rejectedDetails: unknown[] } | undefined;
    await act(async () => {
      out = await result.current.submitValuesDetailed("2026-01", { customers: 5 });
    });
    expect(out?.rejected).toEqual([]);
    expect(out?.rejectedDetails).toEqual([]);
  });
  it("A: value_exists refresca solo y el mensaje conserva el valor escrito como pendiente", async () => {
    const { result } = setup({ "submit-record": { status: 200, body: { rows_processed: 0, rows_rejected: 1, row_errors: [{ field: "customers", reason: "value_exists", record_id: "r1", existing_value: 7 }] } } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const listCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).includes("list-records")).length;
    const before = listCalls();
    let out: { rejected: string[]; rejectedDetails: { message: string }[] } | undefined;
    await act(async () => {
      out = await result.current.submitValuesDetailed("2026-01", { customers: 5 });
    });
    expect(out?.rejected).toEqual(["customers"]);
    expect(out?.rejectedDetails[0].message).toBe(
      "Clientes de ene 2026: ya tenía un valor (7). Tu valor sigue sin guardar: toca Guardar cambios para reemplazarlo o Descartar para dejar el que está."
    );
    expect(listCalls()).toBeGreaterThan(before);
  });
});
