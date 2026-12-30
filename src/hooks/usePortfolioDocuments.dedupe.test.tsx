import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePortfolioDocuments } from "@/hooks/useSharedDocuments";

// AUD-258/165: si el orden del servidor cambia entre páginas, un documento puede llegar dos veces. Datos sintéticos.
const make = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: `d${from + i}`, name: `Doc ${from + i}`, uploaded_at: "2026-12-11T12:00:00Z" }));
afterEach(() => vi.unstubAllGlobals());

describe("usePortfolioDocuments loadAll", () => {
  it("junta las páginas sin repetir documentos (por id)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
      const page = Number(new URL(String(input)).searchParams.get("page"));
      const documents = page === 1 ? make(1, 200) : make(101, 250); // 100 repetidos
      return new Response(JSON.stringify({ documents, total: 250, page, page_size: 200 }), { status: 200 });
    }));
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => usePortfolioDocuments({ loadAll: true, companyIds: ["c1"] }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.documents).toHaveLength(250);
    expect(new Set(result.current.documents.map((d) => d.id)).size).toBe(250);
  });
});
