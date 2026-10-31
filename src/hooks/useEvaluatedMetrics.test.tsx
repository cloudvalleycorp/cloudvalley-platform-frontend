import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);
const spec = { period_from: "2026-01", period_to: "2026-12" };

afterEach(() => vi.unstubAllGlobals());

describe("useEvaluatedMetrics: error de cálculo", () => {
  it("una respuesta 500 se informa como error y sigue sin lanzar", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    const { result } = renderHook(() => useEvaluatedMetrics("c1", ["m1", "m2"], spec), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(true);
    expect(result.current.values).toEqual({});
  });

  it("un 200 donde skipped es legítimo no es error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ values: {}, periods: [], skipped: [{ metric_id: "m1", reason: "Falta configurar la fuente." }], metric_metadata: {}, scenario: "actual" }),
      })
    );
    const { result } = renderHook(() => useEvaluatedMetrics("c1", ["m1"], spec), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(false);
    expect(result.current.skipped).toHaveLength(1);
  });

  it("sin ids pedidos no hay error", () => {
    vi.stubGlobal("fetch", vi.fn());
    const { result } = renderHook(() => useEvaluatedMetrics("c1", [], spec), { wrapper });
    expect(result.current.error).toBe(false);
  });
});
