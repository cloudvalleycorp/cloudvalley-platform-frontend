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

describe("useDocuments.createAndUpload: una subida fallida no deja un documento huérfano (D-02)", () => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  const pdf = () => new File(["abc"], "a.pdf", { type: "application/pdf" });
  const setup = async (uploadUrl: () => Response, deleteRes: () => Response = () => json({ ok: true })) => {
    const calls: { path: string; method?: string; body?: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = String(url).split("?")[0];
        calls.push({ path, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (path.endsWith("/list-documents")) return json({ documents: [] });
        if (path.endsWith("/create-document")) return json({ document_id: "d9" });
        if (path.endsWith("/get-document-upload-url")) return uploadUrl();
        if (path.endsWith("/delete-document")) return deleteRes();
        return json({});
      })
    );
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    return { result, calls };
  };

  it("si falla el pedido de subida borra el documento recién creado", async () => {
    vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result, calls } = await setup(() => json({ error: "x" }, 503));
    expect(await result.current.createAndUpload("f1", "Doc", pdf(), null, true)).toBe(false);
    const del = calls.find((c) => c.path.endsWith("/delete-document"));
    expect(del?.method).toBe("DELETE");
    expect(del?.body).toEqual({ company_id: "c1", document_id: "d9" });
  });

  it("si el borrado también falla avisa que el documento quedó sin archivo", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result } = await setup(() => json({ error: "x" }, 503), () => json({ error: "x" }, 500));
    expect(await result.current.createAndUpload("f1", "Doc", pdf(), null, true)).toBe(false);
    expect(err).toHaveBeenCalledWith(expect.stringContaining("sin archivo"));
  });

  it("reemplazar el archivo de un documento existente no lo borra si falla", async () => {
    vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result, calls } = await setup(() => json({ error: "x" }, 503));
    expect(await result.current.uploadFile("d1", pdf())).toBe(false);
    expect(calls.some((c) => c.path.endsWith("/delete-document"))).toBe(false);
  });
});

describe("useDocuments.linkTask: sin éxito falso", () => {
  const run = async (status: number) => {
    const fetchMock = vi.fn(async (url: string) => {
      const path = String(url).split("?")[0];
      if (path.endsWith("/list-documents")) return new Response(JSON.stringify({ documents: [] }), { status: 200 });
      return new Response(JSON.stringify({ error: "fallo" }), { status });
    });
    vi.stubGlobal("fetch", fetchMock);
    const errorSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const listCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("/list-documents")).length;
    const before = listCalls();
    const ok = await result.current.linkTask("d1", "t1");
    return { ok, errorSpy, reloaded: listCalls() > before };
  };

  it.each([400, 500])("con %i devuelve false, avisa con el toast de error y no recarga", async (status) => {
    const { ok, errorSpy, reloaded } = await run(status);
    expect(ok).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
    expect(reloaded).toBe(false);
  });

  it("con 200 devuelve true", async () => {
    const { ok, errorSpy } = await run(200);
    expect(ok).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("useDocuments: recarga de las tareas del Data Room", () => {
  it("vincular un documento a una tarea invalida las tareas del Roadmap y del Data Room", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ documents: [] }), { status: 200 })));
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const own = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useDocuments("c1"), { wrapper: own });
    await result.current.linkTask("d1", "t1");
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["roadmap", "data-room-tasks", "data-room-documents"]));
  });
});

describe("useDocuments: Revisado (D204)", () => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  const pdf = () => new File(["abc"], "a.pdf", { type: "application/pdf" });
  const doc = (over: Record<string, unknown>) => ({
    id: "d1", folder_id: "f1", category: null, name: "Balance.pdf", status: "uploaded", file_url: null, task_id: null,
    task_title: null, is_public: true, verified_at: null, verified_by: null, created_at: "2026-11-01T00:00:00Z", ...over,
  });
  const setup = async (d: Record<string, unknown>, handler: (path: string) => Response | Promise<Response> = () => json({ ok: true })) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = String(url).split("?")[0];
        if (path.endsWith("/list-documents")) return json({ documents: [d] });
        if (path.endsWith("/get-document-upload-url")) return json({ upload_url: "https://bucket/x", storage_path: "p" });
        if (String(url).startsWith("https://bucket")) return json({});
        return handler(path);
      })
    );
    const { result } = renderHook(() => useDocuments("c1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result;
  };

  it("marcar: toast nuevo y verified_at poblado en la caché", async () => {
    const ok = vi.spyOn(toast, "success").mockImplementation(() => "" as never);
    const result = await setup(doc({ status: "uploaded" }));
    await result.current.setVerified("d1", true);
    expect(ok).toHaveBeenCalledWith("Marcado como revisado.");
    await waitFor(() => expect(result.current.documents[0].status).toBe("verified"));
    expect(result.current.documents[0].verified_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("quitar: toast nuevo y verified_at null", async () => {
    const ok = vi.spyOn(toast, "success").mockImplementation(() => "" as never);
    const result = await setup(doc({ status: "verified", verified_at: "2026-11-02T00:00:00Z", verified_by: "u1" }));
    await result.current.setVerified("d1", false);
    expect(ok).toHaveBeenCalledWith("Ya no figura como revisado.");
    await waitFor(() => expect(result.current.documents[0].status).toBe("uploaded"));
    expect(result.current.documents[0].verified_at).toBeNull();
  });

  it("fallo de red: texto nuevo y restaura status, verified_at y verified_by", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const result = await setup(doc({ status: "verified", verified_at: "2026-11-02T00:00:00Z", verified_by: "u1" }), () => {
      throw new Error("red");
    });
    await result.current.setVerified("d1", false);
    expect(err).toHaveBeenCalledWith("No pudimos actualizar el estado. Inténtalo de nuevo.");
    await waitFor(() => expect(result.current.documents[0].status).toBe("verified"));
    expect(result.current.documents[0].verified_at).toBe("2026-11-02T00:00:00Z");
    expect(result.current.documents[0].verified_by).toBe("u1");
  });

  it("reemplazar el archivo de un documento revisado avisa que vuelve a figurar sin revisar", async () => {
    const ok = vi.spyOn(toast, "success").mockImplementation(() => "" as never);
    const result = await setup(doc({ status: "verified", verified_at: "2026-11-02T00:00:00Z", file_url: "https://x/a.pdf" }));
    expect(await result.current.uploadFile("d1", pdf())).toBe(true);
    expect(ok).toHaveBeenCalledWith("Archivo reemplazado. Vuelve a figurar sin revisar.");
  });

  it.each(["uploaded", "missing"])("subir sobre un documento %s sigue diciendo Documento cargado", async (status) => {
    const ok = vi.spyOn(toast, "success").mockImplementation(() => "" as never);
    const result = await setup(doc({ status }));
    expect(await result.current.uploadFile("d1", pdf())).toBe(true);
    expect(ok).toHaveBeenCalledWith("Documento cargado");
  });
});
