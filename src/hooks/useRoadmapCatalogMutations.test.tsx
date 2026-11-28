import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { useRoadmapCatalogMutations } from "@/hooks/useRoadmapCatalogMutations";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/navigation", () => ({ redirectToLogin: vi.fn() }));

const targets = [
  { id: "c1", name: "Acme" },
  { id: "c2", name: "Beta" },
];

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

const respond = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));

describe("upsertTask: aviso por correo", () => {
  it("éxito: informa cuántas startups avisó el servidor, sin aviso extra", async () => {
    respond(200, { task_id: "t1", notified: 2, notify_failed: false, notify_skipped_company_ids: [] });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0 }, { targets })).toBe(true);
    expect(toast.success).toHaveBeenCalledWith("Tarea creada. Avisamos a 2 startups por correo");
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("con saltadas: la tarea queda creada y avisa a quién no, sin bloquear", async () => {
    respond(200, { task_id: "t1", notified: 1, notify_failed: false, notify_skipped_company_ids: ["c2"] });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0 }, { targets })).toBe(true);
    expect(toast.warning).toHaveBeenCalledWith("No pudimos avisar por correo a Beta; la tarea igual quedó creada");
  });

  it("si el servidor rechaza no hay éxito ni aviso", async () => {
    respond(400, { error: "La startup no está conectada a este fondo" });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0 }, { targets })).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("La startup no está conectada a este fondo");
  });
});

describe("upsertTask: client_request_id (duplicate y 409)", () => {
  it("duplicate: true es un éxito sin repetir el aviso de email", async () => {
    respond(200, { task_id: "t1", duplicate: true, notified: 0 });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0, client_request_id: "abc" }, { targets })).toBe(true);
    expect(toast.success).toHaveBeenCalledWith("Esa tarea ya estaba creada. No la duplicamos.");
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("409 con client_request_id: avisa que se está guardando y no da por creada", async () => {
    respond(409, { error: "request_in_progress" });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0, client_request_id: "abc" }, { targets })).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Esta tarea ya se está guardando. Espera unos segundos y revisa la lista antes de volver a intentar.");
  });

  it("409 not_done sigue con su mensaje propio", async () => {
    respond(409, { code: "not_done" });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0 }, { targets })).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("no está cumplida"));
  });
});
