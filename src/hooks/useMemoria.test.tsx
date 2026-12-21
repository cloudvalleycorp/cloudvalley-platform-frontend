import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useConfirmProposal, useMcpConnections, useMemoryCount, useMemoryPending } from "@/hooks/useMemoria";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function make() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}
afterEach(() => vi.unstubAllGlobals());

describe("hooks de la memoria", () => {
  it("403 not_allowed no se reintenta y queda como error, sin datos", async () => {
    const f = vi.fn(async () => json({ code: "not_allowed" }, 403));
    vi.stubGlobal("fetch", f);
    const { wrapper } = make();
    const { result } = renderHook(() => useMemoryCount(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(f).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBeUndefined();
    expect(result.current.error).toMatchObject({ kind: "not_allowed" });
  });

  it("503 check_failed se reintenta una vez", async () => {
    const f = vi.fn(async () => json({ code: "check_failed" }, 503));
    vi.stubGlobal("fetch", f);
    const { wrapper } = make();
    const { result } = renderHook(() => useMcpConnections(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("la lista de pendientes no se pide si no puede confirmar", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { wrapper } = make();
    renderHook(() => useMemoryPending(false), { wrapper });
    expect(f).not.toHaveBeenCalled();
  });

  it("confirmar: no marca nada hasta la respuesta y tras terminar, incluso con error, vuelve a leer el estado", async () => {
    const f = vi.fn(async (url: string) => (url.endsWith("/brain-confirm") ? json({ code: "hash_mismatch" }, 409) : json({ puede_confirmar: true })));
    vi.stubGlobal("fetch", f);
    const { wrapper } = make();
    const count = renderHook(() => useMemoryCount(), { wrapper });
    await waitFor(() => expect(count.result.current.isSuccess).toBe(true));
    const confirm = renderHook(() => useConfirmProposal(), { wrapper });
    await act(async () => {
      await confirm.result.current.mutateAsync({ proposal_id: "pr_x", hash: "h" }).catch(() => undefined);
    });
    await waitFor(() => expect(confirm.result.current.error).toMatchObject({ kind: "hash_mismatch" }));
    await waitFor(() => expect(f.mock.calls.filter(([u]) => String(u).endsWith("/brain-count-pending")).length).toBe(2));
  });
});
