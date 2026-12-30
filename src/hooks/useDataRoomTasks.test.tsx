import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useDataRoomTasks } from "./useDataRoomTasks";

afterEach(() => vi.restoreAllMocks());
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

describe("AUD-063: useDataRoomTasks", () => {
  it("un 500 es error (isError, estado 500), no una lista vacía de tareas; reintentar vuelve a leer", async () => {
    let ok = false;
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      ok
        ? new Response(JSON.stringify({ pillars: [{ id: "p1", name: "Legal" }], tasks: [{ task_id: "t1", title: "Cap table", pillar_id: "p1", requires_doc: true, status: "done" }] }), { status: 200 })
        : new Response("{}", { status: 500 }),
    );
    const { result } = renderHook(() => useDataRoomTasks("c1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 5000 }); // un reintento automático antes de fallar
    expect(result.current.errorStatus).toBe(500);
    expect(result.current.tasks).toEqual([]);
    ok = true;
    result.current.retry();
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    expect(result.current.isError).toBe(false);
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
