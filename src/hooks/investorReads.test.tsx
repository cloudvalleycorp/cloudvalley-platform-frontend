import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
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

  it("usePortfolioDocuments: sin q ni sort la URL es la de siempre; con ellos los envía (D179)", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ documents: [], total: 0, page: 1, page_size: 50 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const plain = renderHook(() => usePortfolioDocuments({ companyIds: ["c1"] }), { wrapper });
    await waitFor(() => expect(plain.result.current.loading).toBe(false));
    const defaults = renderHook(() => usePortfolioDocuments({ q: "   ", sort: "created_at_asc" }), { wrapper });
    await waitFor(() => expect(defaults.result.current.loading).toBe(false));
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls[0]).toMatch(/\/list-shared-documents\?company_ids=c1&page=1&page_size=50$/);
    expect(urls[1]).toMatch(/\/list-shared-documents\?page=1&page_size=50$/);

    const full = renderHook(() => usePortfolioDocuments({ q: "  Balance  2026 ", sort: "name_desc" }), { wrapper });
    await waitFor(() => expect(full.result.current.loading).toBe(false));
    const url = new URL(String((fetchMock.mock.calls[2] as unknown[])[0]));
    expect(url.searchParams.get("q")).toBe("Balance  2026");
    expect(url.searchParams.get("sort")).toBe("name_desc");
  });

  it("usePortfolioDocuments: envía page y page_size en la URL (la página es parte de la consulta)", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ documents: [], total: 120, page: 3, page_size: 50 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => usePortfolioDocuments({ page: 3, pageSize: 50, q: "bal", sort: "name_asc" }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get("page")).toBe("3");
    expect(url.searchParams.get("page_size")).toBe("50");
    expect(result.current.page).toBe(3);
    expect(result.current.total).toBe(120);
  });

  it("usePortfolioDocuments: al cambiar solo de página conserva la lista anterior (placeholder) hasta que llega la nueva", async () => {
    let release: () => void = () => {};
    const body = (n: number) => JSON.stringify({ documents: [{ id: `d${n}`, name: `Doc ${n}` }], total: 120, page: n, page_size: 50 });
    const fetchMock = vi.fn((input: unknown) => {
      const n = Number(new URL(String(input)).searchParams.get("page"));
      if (n === 2) return new Promise<Response>((resolve) => { release = () => resolve(new Response(body(2), { status: 200 })); });
      return Promise.resolve(new Response(body(n), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(({ page }: { page: number }) => usePortfolioDocuments({ page }), { wrapper, initialProps: { page: 1 } });
    await waitFor(() => expect(result.current.documents[0]?.id).toBe("d1"));
    expect(result.current.isPlaceholderData).toBe(false);
    rerender({ page: 2 });
    await waitFor(() => expect(result.current.isFetching).toBe(true));
    // La página 2 está en vuelo: sigue la lista de la 1, sin pasar por "cargando" ni por la lista vacía.
    expect(result.current.documents[0]?.id).toBe("d1");
    expect(result.current.loading).toBe(false);
    expect(result.current.isPlaceholderData).toBe(true);
    await act(async () => { release(); });
    await waitFor(() => expect(result.current.documents[0]?.id).toBe("d2"));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("usePortfolioDocuments: si cambia otro parámetro (búsqueda) no conserva la lista de la consulta anterior", async () => {
    const fetchMock = vi.fn((input: unknown) => {
      const q = new URL(String(input)).searchParams.get("q");
      if (q) return new Promise<Response>(() => {});
      return Promise.resolve(new Response(JSON.stringify({ documents: [{ id: "d1", name: "Doc 1" }], total: 1 }), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(({ q }: { q: string }) => usePortfolioDocuments({ q }), { wrapper, initialProps: { q: "" } });
    await waitFor(() => expect(result.current.documents).toHaveLength(1));
    rerender({ q: "zzz" });
    await waitFor(() => expect(result.current.loading).toBe(true));
    expect(result.current.documents).toEqual([]);
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("usePortfolioDocuments: un 400 por q o sort es isError (no lista vacía) y enabled=false no consulta", async () => {
    fail(400);
    const bad = renderHook(() => usePortfolioDocuments({ q: "x" }), { wrapper });
    await waitFor(() => expect(bad.result.current.isError).toBe(true));
    expect(bad.result.current.errorStatus).toBe(400);
    const off = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", off);
    renderHook(() => usePortfolioDocuments({ enabled: false }), { wrapper });
    await new Promise((r) => setTimeout(r, 20));
    expect(off).not.toHaveBeenCalled();
  });

  it("usePortfolioDocuments: q y sort forman parte de la clave de caché (otra búsqueda, otra consulta)", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ documents: [], total: 0 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { rerender, result } = renderHook(({ q }: { q: string }) => usePortfolioDocuments({ q }), { wrapper, initialProps: { q: "a" } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ q: "b" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
