import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { INVITE_STORAGE_KEY } from "@/hooks/useInviteParams";
import { rememberPendingMembership, getPendingMembership } from "@/lib/membership";

afterEach(() => vi.unstubAllGlobals());

describe("signOut borra credenciales de invitación y unión (F-02, F-07)", () => {
  it("limpia sessionStorage", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    vi.stubGlobal("location", { ...window.location, assign: vi.fn(), href: "/" });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter>
        <AuthProvider>{children}</AuthProvider>
      </MemoryRouter>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ code: "X", savedAt: Date.now() }));
    rememberPendingMembership("ABC");
    await act(async () => {
      await result.current.signOut();
    });
    expect(sessionStorage.getItem(INVITE_STORAGE_KEY)).toBeNull();
    expect(getPendingMembership()).toBeNull();
  });

  it("vacía la caché de consultas (queryClient.clear) al cerrar sesión", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    vi.stubGlobal("location", { ...window.location, assign: vi.fn(), href: "/" });
    const qc = new QueryClient();
    qc.setQueryData(["counterpart-profile", "x"], { profile: { name: "Fondo ajeno" } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AuthProvider>{children}</AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.signOut();
    });
    expect(qc.getQueryData(["counterpart-profile", "x"])).toBeUndefined();
  });
});
