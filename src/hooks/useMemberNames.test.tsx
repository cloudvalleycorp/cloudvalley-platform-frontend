import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useMemberNames } from "@/hooks/useMemberNames";

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useMemberNames", () => {
  it("devuelve el nombre, y null si falta o tiene aspecto de correo", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ users: [
      { user_id: "u1", full_name: " Mario " },
      { user_id: "u2", full_name: "diego@example.test" },
      { user_id: "u3", full_name: null },
    ] }) }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useMemberNames("c1"), { wrapper: wrap() });
    await waitFor(() => expect(result.current("u1")).toBe("Mario"));
    expect(result.current("u2")).toBeNull();
    expect(result.current("u3")).toBeNull();
    expect(result.current("zzz")).toBeNull();
    expect(result.current(null)).toBeNull();
  });
});
