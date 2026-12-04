import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { SESSION_RETRY } from "@/lib/sessionFetch";

/**
 * Defecto real (2026-12-04): refresh-session devuelve una vista corta, sin `onboarding` ni el portfolio. Renovar la sesión borraba el permiso de
 * crear la startup (y vaciaba el portfolio del fondo) hasta recargar la página.
 */
const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <AuthProvider>{children}</AuthProvider>
  </MemoryRouter>
);
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const base = { email: "a@b.c", user_id: "u1", full_name: "Ana" };

function server(full: Record<string, unknown>, short: Record<string, unknown>, opts: { getFailsAfterLoad?: boolean } = {}) {
  let gets = 0;
  return vi.fn(async (url: string) => {
    if (String(url).endsWith("/refresh-session")) return json({ ...base, ...short });
    gets += 1;
    if (opts.getFailsAfterLoad && gets > 1) return json({}, 500);
    return json({ ...base, ...full });
  });
}

async function mount(fetchMock: ReturnType<typeof server>) {
  vi.stubGlobal("fetch", fetchMock);
  const { result } = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

describe("AuthContext: renovar la sesión no borra lo que la respuesta corta no trae", () => {
  const original = SESSION_RETRY.delaysMs;
  beforeEach(() => {
    SESSION_RETRY.delaysMs = [0, 0];
  });
  afterEach(() => {
    SESSION_RETRY.delaysMs = original;
    vi.unstubAllGlobals();
  });

  const founder = { role: "user", company_id: null, onboarding: { can_create: "startup" } };
  const founderShort = { role: "user", company_id: null };
  const investor = {
    role: "investor",
    fund_id: "f1",
    portfolio_company_ids: ["c1"],
    portfolio_company_names: ["Acme"],
    portfolio_companies: [{ company_id: "c1", name: "Acme", logo_url: null }],
  };
  const investorShort = { role: "investor", fund_id: "f1", portfolio_company_ids: ["viejo"], portfolio_company_names: ["Viejo"] };

  it.each([
    ["con la lectura completa disponible", false],
    ["si la lectura completa falla", true],
  ])("fundador sin startup conserva el permiso de crear %s", async (_n, getFailsAfterLoad) => {
    const result = await mount(server(founder, founderShort, { getFailsAfterLoad }));
    expect(result.current.can_create).toBe("startup");
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(true);
    });
    expect(result.current.can_create).toBe("startup");
  });

  it.each([
    ["con la lectura completa disponible", false],
    ["si la lectura completa falla", true],
  ])("el fondo conserva su portfolio vivo %s", async (_n, getFailsAfterLoad) => {
    const result = await mount(server(investor, investorShort, { getFailsAfterLoad }));
    await act(async () => {
      await result.current.refreshSession();
    });
    expect(result.current.portfolio_company_ids).toEqual(["c1"]);
    expect(result.current.portfolio_companies.map((c) => c.company_id)).toEqual(["c1"]);
  });

  it("al renovar toma los cambios de la lectura completa", async () => {
    let phase = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith("/refresh-session")) {
        phase = 1;
        return json({ ...base, role: "user", company_id: "c9" });
      }
      return json({ ...base, ...(phase ? { role: "user", company_id: "c9", onboarding: { can_create: null } } : founder) });
    });
    const result = await mount(fetchMock);
    await act(async () => {
      await result.current.refreshSession();
    });
    expect(result.current.company_id).toBe("c9");
    expect(result.current.can_create).toBeNull();
  });

  it("si la lectura completa falla y la respuesta corta trae organización, ya no ofrece crear", async () => {
    const result = await mount(server(founder, { role: "user", company_id: "c9" }, { getFailsAfterLoad: true }));
    await act(async () => {
      await result.current.refreshSession();
    });
    expect(result.current.company_id).toBe("c9");
    expect(result.current.can_create).toBeNull();
  });
});
