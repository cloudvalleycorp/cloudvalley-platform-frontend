import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadWorkbookError, uploadWorkbookFile } from "@/lib/workbookIngest";

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status });
const xlsx = () => new File(["x"], "ventas.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
const SIGNED = { "x-goog-content-length-range": "0,26214400", "x-goog-if-generation-match": "0" };
const initOf = (spy: { mock: { calls: unknown[][] } }, i: number) => spy.mock.calls[i][1] as RequestInit;

afterEach(() => vi.restoreAllMocks());

describe("subida de planillas: upload_headers, 412, CORS y 429", () => {
  it("pide supports_upload_headers y reenvía upload_headers tal cual en el PUT", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ upload_id: "u1", upload_url: "https://signed", upload_headers: SIGNED }, 200))
      .mockResolvedValueOnce(new Response("", { status: 200 }));
    await expect(uploadWorkbookFile("c1", xlsx())).resolves.toBe("u1");
    expect(JSON.parse(String(initOf(spy, 0).body)).supports_upload_headers).toBe(true);
    expect(initOf(spy, 1).headers).toMatchObject(SIGNED);
  });

  it("sin upload_headers sube como antes", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ upload_id: "u1", upload_url: "https://signed" }, 200))
      .mockResolvedValueOnce(new Response("", { status: 200 }));
    await uploadWorkbookFile("c1", xlsx());
    expect(Object.keys(initOf(spy, 1).headers as Record<string, string>)).toEqual(["Content-Type"]);
  });

  it("412 pide una URL nueva una sola vez y reintenta", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ upload_id: "u1", upload_url: "https://a", upload_headers: SIGNED }, 200))
      .mockResolvedValueOnce(new Response("", { status: 412 }))
      .mockResolvedValueOnce(json({ upload_id: "u2", upload_url: "https://b", upload_headers: SIGNED }, 200))
      .mockResolvedValueOnce(new Response("", { status: 200 }));
    await expect(uploadWorkbookFile("c1", xlsx())).resolves.toBe("u2");
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("un segundo 412 no reintenta otra vez", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ upload_id: "u1", upload_url: "https://a" }, 200))
      .mockResolvedValueOnce(new Response("", { status: 412 }))
      .mockResolvedValueOnce(json({ upload_id: "u2", upload_url: "https://b" }, 200))
      .mockResolvedValueOnce(new Response("", { status: 412 }));
    const err = (await uploadWorkbookFile("c1", xlsx()).catch((e) => e)) as ReadWorkbookError;
    expect(err.message).toBe("No se pudo subir el archivo. Prueba de nuevo.");
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("error de red en el PUT (CORS): mensaje genérico y aviso en consola", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ upload_id: "u1", upload_url: "https://a", upload_headers: SIGNED }, 200))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = (await uploadWorkbookFile("c1", xlsx()).catch((e) => e)) as ReadWorkbookError;
    expect(err.code).toBe("network");
    expect(err.retryable).toBe(true);
    expect(warn).toHaveBeenCalled();
  });

  it("429 upload_rate_limited con retry_after dice los minutos", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ error: "x", code: "upload_rate_limited", retry_after: 600 }, 429));
    const err = (await uploadWorkbookFile("c1", xlsx()).catch((e) => e)) as ReadWorkbookError;
    expect(err.code).toBe("upload_rate_limited");
    expect(err.message).toBe("Hiciste muchas subidas seguidas. Prueba de nuevo en 10 minutos.");
  });
});
