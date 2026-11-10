import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSheetsSources } from "@/hooks/useSheetsSources";
import { useHasSheetConnections } from "@/hooks/useHasSheetConnections";
import { useAllDocumentShares } from "@/hooks/useAllDocumentShares";
import { usePremiumStatus } from "@/lib/features";

afterEach(() => vi.unstubAllGlobals());

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}

// D-08: lo que es del dueño no se pide a un miembro (el servidor responde 403 y no hay nada que mostrarle).
describe("un miembro no dispara las llamadas del dueño (D-08)", () => {
  it("useSheetsSources deshabilitado no llama al servidor y no queda cargando", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSheetsSources("c1", false));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.connections).toEqual([]);
  });

  it("useSheetsSources habilitado sigue pidiendo los tres listados", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSheetsSources("c1", true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("useHasSheetConnections, useAllDocumentShares y usePremiumStatus deshabilitados no llaman", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const a = renderHook(() => useHasSheetConnections("c1", false), { wrapper });
    const b = renderHook(() => useAllDocumentShares("c1", false), { wrapper });
    const c = renderHook(() => usePremiumStatus("c1", false), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(a.result.current.hasSheets).toBe(false);
    expect(b.result.current.shares).toEqual([]);
    expect(c.result.current).toMatchObject({ locked: false, failed: false, loading: false });
  });
});
