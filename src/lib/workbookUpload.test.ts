import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadWorkbookError, uploadWorkbookFile } from "@/lib/workbookIngest";

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status });
const xlsx = (size = 1000, name = "ventas.xlsx") => {
  const f = new File(["x"], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
afterEach(() => vi.restoreAllMocks());

describe("subida de planillas: códigos del servidor (F-13)", () => {
  it("manda el tamaño declarado", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ upload_id: "u1", upload_url: "https://signed" }, 200)).mockResolvedValueOnce(new Response("", { status: 200 }));
    await expect(uploadWorkbookFile("c1", xlsx(1234))).resolves.toBe("u1");
    expect(JSON.parse(String((spy.mock.calls[0][1] as RequestInit).body))).toMatchObject({ company_id: "c1", file_name: "ventas.xlsx", size_bytes: 1234 });
  });

  it("file_too_large muestra el tope que informa el servidor", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ error: "x", code: "file_too_large", max_bytes: 10 * 1024 * 1024 }, 400));
    const err = (await uploadWorkbookFile("c1", xlsx()).catch((e) => e)) as ReadWorkbookError;
    expect(err.code).toBe("file_too_large");
    expect(err.message).toBe("El archivo pesa más de 10 MB.");
    expect(err.retryable).toBe(false);
  });

  it("file_type_not_allowed dice qué formatos se pueden subir", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ error: "x", code: "file_type_not_allowed", max_bytes: 26214400 }, 400));
    const err = (await uploadWorkbookFile("c1", xlsx()).catch((e) => e)) as ReadWorkbookError;
    expect(err.code).toBe("file_type_not_allowed");
    expect(err.message).toMatch(/Ese tipo de archivo no se puede subir/);
  });

  it("invalid_size pide probar con otro archivo", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ error: "x", code: "invalid_size" }, 400));
    const err = (await uploadWorkbookFile("c1", xlsx()).catch((e) => e)) as ReadWorkbookError;
    expect(err.code).toBe("invalid_size");
    expect(err.message).toBe("No pudimos leer el tamaño del archivo. Prueba con otro.");
  });

  it("un archivo de más de 25 MB se rechaza sin pedir la URL", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const err = (await uploadWorkbookFile("c1", xlsx(26 * 1024 * 1024)).catch((e) => e)) as ReadWorkbookError;
    expect(err.code).toBe("file_too_large");
    expect(err.message).toBe("El archivo pesa más de 25 MB.");
    expect(spy).not.toHaveBeenCalled();
  });
});
