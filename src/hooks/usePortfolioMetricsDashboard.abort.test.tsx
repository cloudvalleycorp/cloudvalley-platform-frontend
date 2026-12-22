import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { usePortfolioMetricsDashboard } from "@/hooks/usePortfolioMetricsDashboard";

afterEach(() => vi.restoreAllMocks());

describe("usePortfolioMetricsDashboard: cancelación", () => {
  it("al desmontar aborta la petición en curso", async () => {
    let signal: AbortSignal | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation((_u, init) => {
      signal = init?.signal ?? undefined;
      return new Promise(() => {});
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { unmount } = renderHook(() => usePortfolioMetricsDashboard({ period: "2026-11" }), { wrapper });
    await waitFor(() => expect(signal).toBeDefined());
    expect(signal!.aborted).toBe(false);
    unmount();
    await waitFor(() => expect(signal!.aborted).toBe(true));
  });
});

describe("usePortfolioMetricsDashboard: enabled opcional", () => {
  const run = async (opts: { enabled?: boolean }) => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ periods: [], rows: [] })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    renderHook(() => usePortfolioMetricsDashboard({ range: "last_6_months" }, opts), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    return spy.mock.calls.length;
  };
  it("sin enabled (Portfolio) pide como antes", async () => {
    expect(await run({})).toBe(1);
  });
  it("con enabled=false no pide", async () => {
    expect(await run({ enabled: false })).toBe(0);
  });
});
