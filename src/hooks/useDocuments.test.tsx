import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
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

describe("useDocuments: subida con validación (M19)", () => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  const setup = async (handler: (path: string, init?: RequestInit) => Response) => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = String(url).split("?")[0];
        calls.push(path);
        if (path.endsWith("/list-documents")) return json({ documents: [] });
        return handler(path, init);
      })
    );
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    return { result, calls };
  };
  const pdf = () => new File(["abc"], "a.pdf", { type: "application/pdf" });

  it("un tipo no permitido no llama al servidor ni crea el documento", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result, calls } = await setup(() => json({}));
    const ok = await result.current.createAndUpload("f1", "Doc", new File(["x"], "a.exe"), null, false);
    expect(ok).toBe(false);
    expect(err).toHaveBeenCalledWith(expect.stringContaining("Ese tipo de archivo no se puede subir"));
    expect(calls.some((c) => c.endsWith("/create-document"))).toBe(false);
  });

  it("envía size_bytes y muestra file_too_large del servidor", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    let sent: Record<string, unknown> = {};
    const { result } = await setup((path, init) => {
      if (path.endsWith("/get-document-upload-url")) {
        sent = JSON.parse(String(init?.body));
        return json({ error: "x", code: "file_too_large", max_bytes: 25 * 1024 * 1024 }, 400);
      }
      return json({});
    });
    expect(await result.current.uploadFile("d1", pdf())).toBe(false);
    expect(sent.size_bytes).toBe(3);
    expect(err).toHaveBeenCalledWith("El archivo pesa más de 25 MB.");
  });

  it("owner_required dice que lo gestiona quien administra la startup", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result } = await setup((path) =>
      path.endsWith("/get-document-upload-url") ? json({ error: "x", code: "owner_required" }, 403) : json({})
    );
    await result.current.uploadFile("d1", pdf());
    expect(err).toHaveBeenCalledWith("Esto lo gestiona quien administra tu startup.");
  });

  it.each([
    ["file_type_not_allowed", "Ese tipo de archivo no se puede subir"],
    ["upload_not_found", "No encontramos el archivo subido"],
  ])("código %s del servidor", async (code, text) => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result } = await setup((path) =>
      path.endsWith("/get-document-upload-url") ? json({ error: "x", code }, 400) : json({})
    );
    await result.current.uploadFile("d1", pdf());
    expect(err).toHaveBeenCalledWith(expect.stringContaining(text));
  });
});
