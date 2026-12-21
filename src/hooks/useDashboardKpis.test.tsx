import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useDashboardKpis } from "@/hooks/useDashboardKpis";

const fetchKpis = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboardKpis", async (orig) => ({ ...(await orig<typeof import("@/lib/dashboardKpis")>()), fetchDashboardKpiIds: fetchKpis }));

const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

describe("useDashboardKpis", () => {
  it("devuelve una lista vacía mientras carga, no la sugerida", async () => {
    fetchKpis.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useDashboardKpis("c1", ["a", "b"]), { wrapper });
    expect(result.current.loading).toBe(true);
    expect(result.current.kpiIds).toEqual([]);
  });

  it("con null devuelve la sugerida y isSaved false; con lista, esa lista e isSaved true", async () => {
    fetchKpis.mockResolvedValue(null);
    const a = renderHook(() => useDashboardKpis("c1", ["a", "b"]), { wrapper });
    await waitFor(() => expect(a.result.current.loading).toBe(false));
    expect(a.result.current.kpiIds).toEqual(["a", "b"]);
    expect(a.result.current.isSaved).toBe(false);
    fetchKpis.mockResolvedValue(["b"]);
    const b = renderHook(() => useDashboardKpis("c2", ["a", "b"]), { wrapper });
    await waitFor(() => expect(b.result.current.isSaved).toBe(true));
    expect(b.result.current.kpiIds).toEqual(["b"]);
  });
});
