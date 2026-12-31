import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useResourceShares } from "@/hooks/useResourceShares";

afterEach(() => vi.unstubAllGlobals());

const connection = { connection_id: "k1", counterpart_name: "Fondo Uno" } as never;

function setup() {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ shares: [] }), { status: 200 })));
  const client = new QueryClient();
  const spy = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useResourceShares("c1", "folder"), { wrapper });
  return { result, spy };
}

const keys = (spy: ReturnType<typeof vi.spyOn>) => spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));

describe("useResourceShares: tras compartir o dejar de compartir se refrescan los rótulos (FND-24)", () => {
  it("compartir invalida los shares y los documentos del Data Room", async () => {
    const { result, spy } = setup();
    await act(() => result.current.shareWith("f1", connection, null));
    expect(keys(spy)).toContain(JSON.stringify(["data-room-all-shares", "c1"]));
    expect(keys(spy)).toContain(JSON.stringify(["data-room-documents", "c1"]));
  });

  it("dejar de compartir también", async () => {
    const { result, spy } = setup();
    await act(() => result.current.unshareWith("f1", connection));
    expect(keys(spy)).toContain(JSON.stringify(["data-room-documents", "c1"]));
  });
});

describe("useResourceShares: un error 5xx al compartir se explica en línea", () => {
  const withStatus = (status: number) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Traceback interno" }), { status })));
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return renderHook(() => useResourceShares("c1", "document"), { wrapper }).result;
  };

  it("500 devuelve texto propio para mostrar bajo la fila, sin el mensaje del servidor", async () => {
    const result = withStatus(500);
    let out: Awaited<ReturnType<typeof result.current.shareWith>> | undefined;
    await act(async () => {
      out = await result.current.shareWith("d1", connection, null);
    });
    expect(out).toEqual({ ok: false, error: "No se pudo guardar el cambio. Inténtalo de nuevo." });
  });
});
