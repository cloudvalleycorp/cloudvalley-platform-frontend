import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn(), message: vi.fn() } }));

import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

function mockApi() {
  vi.spyOn(globalThis, "fetch").mockImplementation((u) => {
    const url = String(u);
    if (url.includes("update-record") || url.includes("delete-record")) return ok({ changed: true, deleted: true, notes: [] });
    if (url.includes("list-metrics")) return ok({ metrics: [{ metric_id: "m1", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", active: true }] });
    if (url.includes("list-records"))
      return ok({
        records: [],
        record_ids: { "2026-10": { cac: "rec-oct" } },
        record_meta: { "2026-10": { cac: { currency: "USD", origin: "manual", submitted_by_user_id: "u1", submitted_at: "2026-10-30T15:00:00Z" } } },
      });
    return ok({ privacy: [] });
  });
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

afterEach(() => {
  vi.restoreAllMocks();
  toastSuccess.mockReset();
});

describe("useFinancialMetrics: aviso Deshacer", () => {
  it("el rótulo del aviso es el del mes del cambio (octubre) aunque la pantalla ya muestre noviembre", async () => {
    mockApi();
    const onUndo = vi.fn();
    const { result } = renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-10" }), { wrapper });
    await waitFor(() => expect(result.current.recordIds["2026-10"]?.cac).toBe("rec-oct"));
    await act(async () => {
      await result.current.correctValue("2026-10", "cac", 1200, { onUndo });
    });
    const action = toastSuccess.mock.calls.at(-1)?.[1]?.action;
    expect(toastSuccess.mock.calls.at(-1)?.[0]).toBe("Valor corregido.");
    // el usuario ya cambió de mes: el aviso se pulsa después y sigue diciendo octubre
    action.onClick();
    expect(onUndo).toHaveBeenCalledWith(expect.objectContaining({ recordId: "rec-oct", label: "CAC de oct 2026", currency: "USD", valueType: "money" }));
  });

  it("eliminar también ofrece Deshacer con el rótulo del mes eliminado", async () => {
    mockApi();
    const onUndo = vi.fn();
    const { result } = renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-10" }), { wrapper });
    await waitFor(() => expect(result.current.recordIds["2026-10"]?.cac).toBe("rec-oct"));
    await act(async () => {
      await result.current.removeValue("2026-10", "cac", { onUndo });
    });
    toastSuccess.mock.calls.at(-1)?.[1]?.action.onClick();
    expect(onUndo).toHaveBeenCalledWith(expect.objectContaining({ recordId: "rec-oct", label: "CAC de oct 2026" }));
  });
});
