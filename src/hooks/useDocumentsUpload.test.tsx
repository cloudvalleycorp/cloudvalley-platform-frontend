import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useDocuments } from "@/hooks/useDocuments";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const json = (b: unknown, status = 200, headers?: Record<string, string>) => new Response(JSON.stringify(b), { status, headers });
const SIGNED = { "x-goog-content-length-range": "0,26214400", "x-goog-if-generation-match": "0" };
const pdf = () => new File(["abc"], "a.pdf", { type: "application/pdf" });
type Call = { url: string; init?: RequestInit };

const setup = async (urlResponses: Array<() => Response>, putResponses: Array<() => Response | Error>) => {
  const calls: Call[] = [];
  let u = 0;
  let p = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const path = String(url).split("?")[0];
      if (path.endsWith("/list-documents")) return json({ documents: [] });
      if (path.endsWith("/get-document-upload-url")) return urlResponses[Math.min(u++, urlResponses.length - 1)]();
      if (path.endsWith("/confirm-document-upload")) return json({ ok: true });
      if (String(url).startsWith("https://bucket")) {
        const r = putResponses[Math.min(p++, putResponses.length - 1)]();
        if (r instanceof Error) throw r;
        return r;
      }
      return json({});
    })
  );
  const { result } = renderHook(() => useDocuments("c1"), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  return { result, calls };
};
const puts = (calls: Call[]) => calls.filter((c) => c.url.startsWith("https://bucket"));
const urlCalls = (calls: Call[]) => calls.filter((c) => c.url.endsWith("/get-document-upload-url"));

describe("useDocuments: subir un documento con tarea refresca el Roadmap (INV-08)", () => {
  it("createAndUpload con task_id invalida la consulta del roadmap para no mostrar la tarea pendiente", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
    const spy = vi.spyOn(client, "invalidateQueries");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = String(url).split("?")[0];
        if (path.endsWith("/list-documents")) return json({ documents: [] });
        if (path.endsWith("/create-document")) return json({ document_id: "d1" });
        if (path.endsWith("/get-document-upload-url")) return json({ upload_url: "https://bucket/x", storage_path: "p", upload_headers: SIGNED });
        if (path.endsWith("/confirm-document-upload")) return json({ ok: true });
        if (String(url).startsWith("https://bucket")) return new Response(null, { status: 200 });
        return json({});
      }),
    );
    const { result } = renderHook(() => useDocuments("c1"), {
      wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const ok = await result.current.createAndUpload("f1", "Cap table", pdf(), "t1", false);
    expect(ok).toBe(true);
    expect(spy).toHaveBeenCalledWith({ queryKey: ["roadmap"] });
  });
});

describe("useDocuments.uploadFile: upload_headers, 412, CORS y 429", () => {
  it("con upload_headers: los pide y los reenvía tal cual en el PUT", async () => {
    vi.spyOn(toast, "success").mockImplementation(() => "" as never);
    const { result, calls } = await setup(
      [() => json({ upload_url: "https://bucket/a", storage_path: "p", upload_headers: SIGNED })],
      [() => new Response("", { status: 200 })]
    );
    expect(await result.current.uploadFile("d1", pdf())).toBe(true);
    expect(JSON.parse(String(urlCalls(calls)[0].init?.body)).supports_upload_headers).toBe(true);
    expect(puts(calls)[0].init?.headers).toEqual(SIGNED);
  });

  it("sin upload_headers sube como antes (PUT sin encabezados extra)", async () => {
    vi.spyOn(toast, "success").mockImplementation(() => "" as never);
    const { result, calls } = await setup([() => json({ upload_url: "https://bucket/a", storage_path: "p" })], [() => new Response("", { status: 200 })]);
    expect(await result.current.uploadFile("d1", pdf())).toBe(true);
    expect(puts(calls)[0].init?.headers).toBeUndefined();
  });

  it("412 pide una URL nueva una sola vez y reintenta", async () => {
    vi.spyOn(toast, "success").mockImplementation(() => "" as never);
    const { result, calls } = await setup(
      [
        () => json({ upload_url: "https://bucket/a", storage_path: "p", upload_headers: SIGNED }),
        () => json({ upload_url: "https://bucket/b", storage_path: "p", upload_headers: SIGNED }),
      ],
      [() => new Response("", { status: 412 }), () => new Response("", { status: 200 })]
    );
    expect(await result.current.uploadFile("d1", pdf())).toBe(true);
    expect(urlCalls(calls)).toHaveLength(2);
    expect(puts(calls).map((c) => c.url)).toEqual(["https://bucket/a", "https://bucket/b"]);
  });

  it("un segundo 412 falla sin pedir una tercera URL", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result, calls } = await setup([() => json({ upload_url: "https://bucket/a", storage_path: "p" })], [() => new Response("", { status: 412 })]);
    expect(await result.current.uploadFile("d1", pdf())).toBe(false);
    expect(urlCalls(calls)).toHaveLength(2);
    expect(err).toHaveBeenCalledWith("No se pudo subir el archivo");
  });

  it("error de red en el PUT (CORS): mensaje genérico y aviso en consola", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = await setup(
      [() => json({ upload_url: "https://bucket/a", storage_path: "p", upload_headers: SIGNED })],
      [() => new TypeError("Failed to fetch")]
    );
    expect(await result.current.uploadFile("d1", pdf())).toBe(false);
    expect(err).toHaveBeenCalledWith("No se pudo subir el archivo");
    expect(warn).toHaveBeenCalled();
  });

  it("429 upload_rate_limited con retry_after muestra los minutos", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result } = await setup([() => json({ error: "x", code: "upload_rate_limited", retry_after: 300 }, 429)], []);
    expect(await result.current.uploadFile("d1", pdf())).toBe(false);
    expect(err).toHaveBeenCalledWith("Hiciste muchas subidas seguidas. Prueba de nuevo en 5 minutos.");
  });

  it("429 con el encabezado Retry-After también", async () => {
    const err = vi.spyOn(toast, "error").mockImplementation(() => "" as never);
    const { result } = await setup([() => json({ error: "x", code: "upload_rate_limited" }, 429, { "Retry-After": "120" })], []);
    await result.current.uploadFile("d1", pdf());
    expect(err).toHaveBeenCalledWith("Hiciste muchas subidas seguidas. Prueba de nuevo en 2 minutos.");
  });
});
