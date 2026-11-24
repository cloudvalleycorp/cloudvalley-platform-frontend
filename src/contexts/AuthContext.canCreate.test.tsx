import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { getReadOnlyState, reportServerReadOnly } from "@/lib/readOnly";

afterEach(() => vi.unstubAllGlobals());

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <AuthProvider>{children}</AuthProvider>
  </MemoryRouter>
);
const session = (over: Record<string, unknown>) => new Response(JSON.stringify({ email: "a@b.c", role: "user", user_id: "u1", ...over }), { status: 200 });

async function load(res: Response) {
  vi.stubGlobal("fetch", vi.fn(async () => res));
  const { result } = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

describe("AuthContext: onboarding.can_create de get-session", () => {
  it("startup y fondo se aceptan", async () => {
    expect((await load(session({ onboarding: { can_create: "startup" } }))).current.can_create).toBe("startup");
    expect((await load(session({ role: "investor", onboarding: { can_create: "fund" } }))).current.can_create).toBe("fund");
  });

  it("null, ausente o un valor desconocido es 'no puede crear' (falla cerrada)", async () => {
    expect((await load(session({ onboarding: { can_create: null } }))).current.can_create).toBeNull();
    expect((await load(session({}))).current.can_create).toBeNull();
    expect((await load(session({ onboarding: { can_create: "admin" } }))).current.can_create).toBeNull();
    expect((await load(session({ onboarding: "startup" }))).current.can_create).toBeNull();
  });

  it("sin sesión no puede crear", async () => {
    expect((await load(new Response("{}", { status: 401 }))).current.can_create).toBeNull();
  });
});

describe("AuthContext: cerrar sesión limpia el solo lectura", () => {
  it("signOut reinicia el estado del 403 plan_read_only", async () => {
    vi.stubGlobal("location", { ...window.location, assign: vi.fn(), href: "/" });
    const result = await load(session({}));
    reportServerReadOnly();
    expect(getReadOnlyState().blockedByServer).toBe(true);
    await result.current.signOut();
    expect(getReadOnlyState().blockedByServer).toBe(false);
  });
});
