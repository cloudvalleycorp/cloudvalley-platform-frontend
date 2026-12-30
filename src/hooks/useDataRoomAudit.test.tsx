import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useDocuments } from "@/hooks/useDocuments";
import { useDocumentFolders } from "@/hooks/useDocumentFolders";

afterEach(() => vi.unstubAllGlobals());

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe("useDocumentFolders: renombrar, mover o borrar refrescan documentos y accesos (AUD-352)", () => {
  it.each(["renameFolder", "moveFolder", "deleteFolder"] as const)("%s invalida documentos y shares", async (action) => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("list") ? json({ folders: [] }) : json({}))));
    const client = new QueryClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useDocumentFolders("c1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      if (action === "renameFolder") await result.current.renameFolder("f1", "Nuevo");
      else if (action === "moveFolder") await result.current.moveFolder("f1", null);
      else await result.current.deleteFolder("f1");
    });
    const keys = spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    expect(keys).toContain(JSON.stringify(["data-room-documents", "c1"]));
    expect(keys).toContain(JSON.stringify(["data-room-all-shares", "c1"]));
  });
});

describe("useDocuments.togglePrivacy: la reversión vuelve al valor previo (AUD-293)", () => {
  it("si el servidor falla, el documento vuelve a su valor previo (no al contrario de lo pedido)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("privacy") ? json({ error: "x" }, 500) : json({ documents: [{ id: "d1", name: "Doc", is_public: true, status: "uploaded" }] }),
      ),
    );
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.documents).toHaveLength(1));
    await act(async () => {
      await result.current.togglePrivacy("d1", true);
    });
    expect(result.current.documents[0].is_public).toBe(true);
  });
});
