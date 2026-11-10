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

describe("upsertTask: aviso por email", () => {
  it("éxito: informa cuántas startups avisó el servidor, sin aviso extra", async () => {
    respond(200, { task_id: "t1", notified: 2, notify_failed: false, notify_skipped_company_ids: [] });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0 }, { targets })).toBe(true);
    expect(toast.success).toHaveBeenCalledWith("Tarea creada. Avisamos a 2 startups por email");
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("con saltadas: la tarea queda creada y avisa a quién no, sin bloquear", async () => {
    respond(200, { task_id: "t1", notified: 1, notify_failed: false, notify_skipped_company_ids: ["c2"] });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0 }, { targets })).toBe(true);
    expect(toast.warning).toHaveBeenCalledWith("No pudimos avisar por email a Beta; la tarea igual quedó creada");
  });

  it("si el servidor rechaza no hay éxito ni aviso", async () => {
    respond(400, { error: "La startup no está conectada a este fondo" });
    const { result } = renderHook(() => useRoadmapCatalogMutations());
    expect(await result.current.upsertTask({ title: "x", order_index: 0 }, { targets })).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("La startup no está conectada a este fondo");
  });
});
