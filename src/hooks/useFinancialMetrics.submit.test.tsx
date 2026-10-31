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
