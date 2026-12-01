import { afterEach, describe, expect, it, vi } from "vitest";
import { STORAGE_EXHAUSTED_NOTE, STORAGE_FULL_MESSAGE, STORAGE_PLAN_DEPENDENT, storageCodeMessage, storageLimitMessage, storageModel, storagePlanValues } from "@/lib/storageLimits";
import { ReadWorkbookError, uploadWorkbookFile } from "@/lib/workbookIngest";

const GB = 1024 ** 3;
afterEach(() => vi.restoreAllMocks());

describe("Espacio para documentos: modelo", () => {
  it("sin claves del servidor o sin tope no hay fila: no se inventa un límite", () => {
    expect(storageModel(undefined)).toBeNull();
    expect(storageModel({})).toBeNull();
    expect(storageModel({ limits: { storage_bytes_max: null }, usage: { bytes: 5 } })).toBeNull();
    expect(storageModel({ limits: { storage_bytes_max: GB } })).toBeNull();
  });
  it("normal, cerca y lleno con el texto del dueño", () => {
    const base = (bytes: number) => storageModel({ limits: { storage_bytes_max: GB }, usage: { bytes } })!;
    expect(base(0.25 * GB)).toMatchObject({ level: "normal", summary: "Estás usando 256,0 MB de 1,0 GB de espacio para tus documentos.", note: null });
    expect(base(0.85 * GB)).toMatchObject({ level: "near", note: "Puedes seguir subiendo." });
    expect(base(GB)).toMatchObject({ level: "exhausted", note: STORAGE_EXHAUSTED_NOTE });
    expect(STORAGE_EXHAUSTED_NOTE).toBe("Llegaste al espacio de tu plan. Todo lo que ya has cargado sigue disponible.");
  });
  it("falla de verificación: desconocido, sin cifras", () => {
    expect(storageModel({ storage_state: "check_failed", limits: null, usage: null })).toMatchObject({ level: "unknown", used: null });
  });
  it("la tabla solo muestra el valor del plan vigente; lo demás es 'Según tu plan'", () => {
    const r = { limits: { storage_bytes_max: 2 * GB }, usage: { bytes: 0 } };
    expect(storagePlanValues(r, "basic")).toEqual({ basic: "2,0 GB", premium: STORAGE_PLAN_DEPENDENT });
    expect(storagePlanValues(r, "premium")).toEqual({ basic: STORAGE_PLAN_DEPENDENT, premium: "2,0 GB" });
    expect(storagePlanValues(undefined, "basic")).toEqual({ basic: STORAGE_PLAN_DEPENDENT, premium: STORAGE_PLAN_DEPENDENT });
    expect(storagePlanValues(r, null)).toEqual({ basic: STORAGE_PLAN_DEPENDENT, premium: STORAGE_PLAN_DEPENDENT });
  });
});

describe("Errores de subida por límite del plan", () => {
  it("storage_limit_reached, documents_limit_reached y workbooks_limit_reached dicen el texto acordado", () => {
    const text = "Esta subida supera el espacio de tu plan. Todo lo que ya has cargado sigue disponible. Puedes borrar archivos propios o escribir a team@cloudvalley.vc.";
    for (const code of ["storage_limit_reached", "documents_limit_reached", "workbooks_limit_reached"]) {
      expect(storageCodeMessage(code)).toBe(text);
      expect(storageLimitMessage({ code, used: 1, limit: 2 })).toBe(text);
    }
  });
  it("file_too_large del plan nombra el tope por archivo; sin tope del plan lo resuelve el mensaje global", () => {
    expect(storageLimitMessage({ code: "file_too_large", used: 30 * 1024 ** 2, limit: 10 * 1024 ** 2 })).toContain("10,0 MB");
    expect(storageLimitMessage({ code: "file_too_large" })).toBeNull();
  });
  it("storage_check_failed es reintentable y no habla de límites; otros códigos no son de límites", () => {
    expect(storageCodeMessage("storage_check_failed")).toMatch(/Intenta de nuevo/);
    expect(storageLimitMessage({ code: "owner_required" })).toBeNull();
    expect(storageLimitMessage(null)).toBeNull();
  });

  it("la subida de planillas mapea el 409 al texto acordado sin tocar el archivo elegido", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: "x", code: "storage_limit_reached", used: 9, limit: 9 }), { status: 409 }));
    const file = new File(["a,b"], "datos.csv", { type: "text/csv" });
    const err = (await uploadWorkbookFile("c1", file).catch((e) => e)) as ReadWorkbookError;
    expect(err).toBeInstanceOf(ReadWorkbookError);
    expect(err.code).toBe("storage_limit_reached");
    expect(err.message).toBe(STORAGE_FULL_MESSAGE);
    expect(err.retryable).toBe(false);
    expect(file.name).toBe("datos.csv");
  });
  it("la subida de planillas: 413 file_too_large con tope del plan y 503 storage_check_failed reintentable", async () => {
    const file = new File(["a,b"], "datos.csv", { type: "text/csv" });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ code: "file_too_large", used: 5, limit: 4 }), { status: 413 }));
    const big = (await uploadWorkbookFile("c1", file).catch((e) => e)) as ReadWorkbookError;
    expect(big.code).toBe("file_too_large");
    expect(big.message).toMatch(/tamaño máximo de tu plan/);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ code: "storage_check_failed" }), { status: 503 }));
    const chk = (await uploadWorkbookFile("c1", file).catch((e) => e)) as ReadWorkbookError;
    expect(chk.code).toBe("storage_check_failed");
    expect(chk.retryable).toBe(true);
  });
});
