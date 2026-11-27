import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import { useCohortFilter } from "@/hooks/useCohortFilter";

afterEach(() => vi.restoreAllMocks());

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={["/portfolio?cohorte=a1"]}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })}>{children}</QueryClientProvider>
  </MemoryRouter>
);

describe("useCohortFilter: error de carga (UX-18)", () => {
  it("expone el error con reintento, no filtra la lista y se recupera", async () => {
    let fail = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      fail ? new Response("{}", { status: 403 }) : new Response(JSON.stringify({ cohorts: [], connections: [] }), { status: 200 }),
    );
    const companies = [{ id: "c1" }];
    const { result } = renderHook(() => useCohortFilter(companies, true), { wrapper });
    await waitFor(() => expect(result.current.loadError).not.toBeNull());
    expect(result.current.loadError?.status).toBe(403);
    expect(result.current.filtered).toEqual(companies);
    fail = false;
    act(() => result.current.loadError?.retry());
    await waitFor(() => expect(result.current.loadError).toBeNull());
  });
});
