import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSharedFinancialReports } from "@/hooks/useSharedFinancialReports";
import { usePortfolioTasks } from "@/hooks/usePortfolioTasks";
import { useSharedDocuments, usePortfolioDocuments } from "@/hooks/useSharedDocuments";
import { useRoadmapPillars } from "@/hooks/useRoadmapPillars";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const fail = (status: number) => vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status })));
afterEach(() => vi.unstubAllGlobals());

describe("lecturas del fondo: un fallo no se vuelve lista vacía", () => {
  it("useSharedFinancialReports: 500 es isError", async () => {
    fail(500);
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorStatus).toBe(500);
    expect(result.current.forbidden).toBe(false);
  });

  it("useSharedFinancialReports: 403 sigue siendo 'forbidden', no error", async () => {
    fail(403);
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.forbidden).toBe(true));
    expect(result.current.isError).toBe(false);
  });

  it("usePortfolioTasks: 500 es isError con retry", async () => {
    fail(500);
    const { result } = renderHook(() => usePortfolioTasks({ page_size: 10 }), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(typeof result.current.retry).toBe("function");
    expect(result.current.tasks).toEqual([]);
  });

  it("usePortfolioTasks: 200 vacío no es error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ tasks: [] }), { status: 200 })));
    const { result } = renderHook(() => usePortfolioTasks({ page_size: 10 }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isError).toBe(false);
  });

  it("useSharedDocuments y usePortfolioDocuments: 500 es isError", async () => {
    fail(500);
    const a = renderHook(() => useSharedDocuments("c1"), { wrapper });
    const b = renderHook(() => usePortfolioDocuments({}), { wrapper });
    await waitFor(() => expect(a.result.current.isError).toBe(true));
    await waitFor(() => expect(b.result.current.isError).toBe(true));
  });

  it("useRoadmapPillars: 500 es isError, 200 con lista no", async () => {
    fail(500);
    const bad = renderHook(() => useRoadmapPillars(), { wrapper });
    await waitFor(() => expect(bad.result.current.isError).toBe(true));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ pillars: [{ id: "p1" }] }), { status: 200 })));
    const good = renderHook(() => useRoadmapPillars(), { wrapper });
    await waitFor(() => expect(good.result.current.pillars).toHaveLength(1));
    expect(good.result.current.isError).toBe(false);
  });
});
