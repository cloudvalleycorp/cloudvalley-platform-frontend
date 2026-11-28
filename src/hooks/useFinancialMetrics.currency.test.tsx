import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }));

import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";

afterEach(() => {
  vi.unstubAllGlobals();
  toastError.mockReset();
});

function setup(submitResponse: () => { status: number; body: unknown } = () => ({ status: 200, body: { rows_processed: 1, row_errors: [] } })) {
  const submits: Array<Record<string, unknown>> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body, clone() { return this; } });
      if (url.includes("submit-record")) {
        submits.push(JSON.parse(String(init?.body)));
        const r = submitResponse();
        return json(r.body, r.status);
      }
      if (url.includes("list-metrics")) {
        return json({
          metrics: [
            { metric_id: "m1", name: "Revenue", category: "revenue", metric_type: "input", input_key: "revenue", value_type: "money", active: true },
            { metric_id: "m2", name: "Clientes", category: "revenue", metric_type: "input", input_key: "customers", value_type: "count", active: true },
          ],
        });
      }
      if (url.includes("list-records")) return json({ records: [], record_ids: {} });
      if (url.includes("list-metric-privacy")) return json({ privacy: [] });
      return json({ logs: [] });
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-01" }), { wrapper });
  return { ...hook, submits };
}

describe("useFinancialMetrics.submitValues y la moneda (D-01)", () => {
  it("envia la moneda cuando la carga incluye una metrica de dinero", async () => {
    const { result, submits } = setup();
    await waitFor(() => expect(result.current.metrics.length).toBe(2));
    let ok = false;
    await act(async () => {
      ok = await result.current.submitValues("2026-01", { revenue: 18000 }, "actual", "USD");
    });
    expect(ok).toBe(true);
    expect(submits[0].currency).toBe("USD");
  });

  it("sin moneda y con una metrica de dinero no llama al servidor y pide elegirla", async () => {
    const { result, submits } = setup();
    await waitFor(() => expect(result.current.metrics.length).toBe(2));
    let ok = true;
    await act(async () => {
      ok = await result.current.submitValues("2026-01", { revenue: 18000 });
    });
    expect(ok).toBe(false);
    expect(submits).toHaveLength(0);
    expect(toastError).toHaveBeenCalledWith("Elige la moneda de este valor");
  });

  it("una metrica que no es dinero se guarda sin moneda", async () => {
    const { result, submits } = setup();
    await waitFor(() => expect(result.current.metrics.length).toBe(2));
    let ok = false;
    await act(async () => {
      ok = await result.current.submitValues("2026-01", { customers: 40 });
    });
    expect(ok).toBe(true);
    expect(submits[0]).not.toHaveProperty("currency");
  });

  it("un 400 currency_required muestra el mensaje claro y no el codigo", async () => {
    const { result } = setup(() => ({ status: 400, body: { error: "currency_required", code: "currency_required" } }));
    await waitFor(() => expect(result.current.metrics.length).toBe(2));
    await act(async () => {
      await result.current.submitValues("2026-01", { customers: 40 });
    });
    expect(toastError).toHaveBeenCalledWith("Elige la moneda de este valor");
    expect(toastError).not.toHaveBeenCalledWith("currency_required");
  });
});
