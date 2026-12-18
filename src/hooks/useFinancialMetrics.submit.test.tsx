import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";

afterEach(() => vi.unstubAllGlobals());

function setup(recordsAfterSave: () => Promise<unknown>) {
  let saved = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const json = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
      if (url.includes("submit-record")) {
        saved = true;
        return json({ import_log_id: "l", period: "2026-01", rows_processed: 1, rows_rejected: 0, row_errors: [], warnings: [] });
      }
      if (url.includes("list-records")) {
        if (saved) return recordsAfterSave();
        return json({ records: [], record_ids: {} });
      }
      if (url.includes("list-metrics")) return json({ metrics: [] });
      if (url.includes("list-metric-privacy")) return json({ privacy: [] });
      return json({ logs: [] });
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-01" }), { wrapper });
}

describe("useFinancialMetrics.submitText", () => {
  it("no devuelve guardado hasta que termina la recarga del valor", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { result } = setup(async () => {
      await gate;
      return { ok: true, status: 200, json: async () => ({ records: [{ period: "2026-01" }], record_ids: {} }) };
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let settled = false;
    let outcome: unknown;
    const p = result.current.submitText("2026-01", "cac", "5", "USD").then((o) => {
      settled = true;
      outcome = o;
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(settled).toBe(false);
    await act(async () => {
      release();
      await p;
    });
    expect(outcome).toEqual({ status: "saved", currencyMissing: false });
  });

  it("si la recarga falla lo informa en refreshFailed", async () => {
    const { result } = setup(async () => {
      throw new Error("red");
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.submitText("2026-01", "cac", "5", "USD");
    });
    expect(outcome).toEqual({ status: "saved", currencyMissing: false, refreshFailed: true });
  });
});

describe("useFinancialMetrics: carga manual pausada (M30)", () => {
  afterEach(() => vi.restoreAllMocks());
  const respond = (submit: () => Response) => {
    vi.spyOn(globalThis, "fetch").mockImplementation((u) => {
      const url = String(u);
      if (url.includes("submit-record")) return Promise.resolve(submit());
      if (url.includes("list-records")) return Promise.resolve(new Response(JSON.stringify({ records: [], record_ids: {} }), { status: 200 }));
      if (url.includes("list-metrics")) return Promise.resolve(new Response(JSON.stringify({ metrics: [] }), { status: 200 }));
      return Promise.resolve(new Response(JSON.stringify({ privacy: [], logs: [] }), { status: 200 }));
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-01" }), { wrapper });
  };
  const paused = () => new Response(JSON.stringify({ error: "forbidden", code: "manual_form_disabled", message: "x" }), { status: 403 });

  it("submitText con 403 manual_form_disabled marca notEnabled", async () => {
    const { result } = respond(paused);
    await waitFor(() => expect(result.current.loading).toBe(false));
    let outcome: { status: string; message?: string } | undefined;
    await act(async () => {
      outcome = await result.current.submitText("2026-01", "cac", "5", "USD");
    });
    expect(outcome?.message).toBe("La carga manual de tu startup está en pausa. Escríbenos a team@cloudvalley.vc.");
    await waitFor(() => expect(result.current.notEnabled).toBe(true));
  });

  it("submitText con un 403 sin code no marca notEnabled", async () => {
    const { result } = respond(() => new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.submitText("2026-01", "cac", "5", "USD");
    });
    expect(result.current.notEnabled).toBe(false);
  });

  it("submitValues con 403 manual_form_disabled marca notEnabled y falla", async () => {
    const { result } = respond(paused);
    await waitFor(() => expect(result.current.loading).toBe(false));
    let ok = true;
    await act(async () => {
      ok = await result.current.submitValues("2026-01", { cac: 5 });
    });
    expect(ok).toBe(false);
    await waitFor(() => expect(result.current.notEnabled).toBe(true));
  });

  it("submitValues con un 400 que menciona manual_form ya no se interpreta por el texto", async () => {
    const { result } = respond(() => new Response(JSON.stringify({ error: "manual_form habilitado" }), { status: 400 }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.submitValues("2026-01", { cac: 5 });
    });
    expect(result.current.notEnabled).toBe(false);
  });
});

describe("useFinancialMetrics: record_meta_by_currency (M1)", () => {
  afterEach(() => vi.restoreAllMocks());
  const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  const run = async (listRecords: unknown) => {
    vi.spyOn(globalThis, "fetch").mockImplementation((u) => {
      const url = String(u);
      if (url.includes("list-metrics")) return ok({ metrics: [{ metric_id: "m1", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", active: true }] });
      if (url.includes("list-records")) return ok(listRecords);
      return ok({ privacy: [] });
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-10" }), { wrapper });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook.result.current;
  };

  it("expone autor y fecha por moneda, con la clave none para sin moneda", async () => {
    const r = await run({
      records: [],
      record_meta_by_currency: {
        "2026-10": { cac: { USD: { currency: "USD", origin: "manual", submitted_by_user_id: "u1", submitted_at: "2026-10-30T15:00:00Z", updated_at: "x" }, none: { currency: null, origin: "manual", submitted_by_user_id: "u2", submitted_at: "2026-10-31T15:00:00Z" } } },
      },
    });
    expect(r.recordMetaByCurrency["2026-10"].cac.USD).toEqual({ origin: "manual", submitted_by_user_id: "u1", submitted_at: "2026-10-30T15:00:00Z", edited_by_user_id: null, edited_at: null });
    expect(r.recordMetaByCurrency["2026-10"].cac.none.submitted_by_user_id).toBe("u2");
  });

  it("un investor recibe solo la moneda: sin autor ni fecha", async () => {
    const r = await run({ records: [], record_meta_by_currency: { "2026-10": { cac: { USD: { currency: "USD" }, ARS: { currency: "ARS" } } } } });
    expect(r.recordMetaByCurrency["2026-10"].cac.USD).toEqual({ origin: null, submitted_by_user_id: null, submitted_at: null, edited_by_user_id: null, edited_at: null });
  });

  it("sin el campo queda vacío y el resto de la lectura no cambia", async () => {
    const r = await run({ records: [], record_meta: { "2026-10": { cac: { currency: "USD", origin: "manual", submitted_by_user_id: "u1", submitted_at: "t" } } } });
    expect(r.recordMetaByCurrency).toEqual({});
    expect(r.recordMeta["2026-10"].cac.submitted_by_user_id).toBe("u1");
  });
});
