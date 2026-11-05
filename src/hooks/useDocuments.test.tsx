import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useDocuments } from "@/hooks/useDocuments";
import { useDocumentFolders } from "@/hooks/useDocumentFolders";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => vi.unstubAllGlobals());

describe("useDocuments y useDocumentFolders exponen el error en vez de devolver []", () => {
  it("useDocuments: 500 queda como isError con su estado, no como lista vacía", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorStatus).toBe(500);
    expect(result.current.documents).toEqual([]);
  });

  it("useDocuments: 403 no se reintenta y expone el estado", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorStatus).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("useDocuments: 200 con lista vacía no es error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ documents: [] }), { status: 200 })));
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isError).toBe(false);
  });

  it("useDocumentFolders: 500 queda como isError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const { result } = renderHook(() => useDocumentFolders("c1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorStatus).toBe(500);
  });
});
