import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, GET_SESSION_URL } from "@/contexts/AuthContext";
import { IDENTITY_CHANGE_MARK_KEY } from "@/lib/sessionIdentity";
import { AppLayout } from "./AppLayout";

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("./AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const ana = { email: "ana@x.co", user_id: "uA", role: "user", company_id: "cA", company_name: "Organizacion de Ana", fund_id: null, is_owner: true, full_name: "Ana Perez" };
const otra = { email: "otra@x.co", user_id: "uB", role: "user", company_id: "cB", company_name: "Organizacion Otra", fund_id: null, is_owner: true, full_name: "Otra Persona" };

let current: unknown;

beforeEach(() => {
  sessionStorage.clear();
  current = ana;
  vi.stubGlobal("location", { ...window.location, assign: vi.fn(), href: "/" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (String(url) === GET_SESSION_URL ? json(current) : json({}))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("AppLayout con cambio de persona dentro de la ventana anti-bucle", () => {
  it("no deja visibles el nombre ni la organizacion de la persona anterior: va a /login", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<p>pantalla de login</p>} />
              <Route
                path="/dashboard"
                element={
                  <AppLayout>
                    <p>contenido</p>
                  </AppLayout>
                }
              />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Organizacion de Ana")).toBeInTheDocument();

    sessionStorage.setItem(IDENTITY_CHANGE_MARK_KEY, String(Date.now()));
    current = otra;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(await screen.findByText("pantalla de login")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Organizacion de Ana")).toBeNull());
    expect(screen.queryByText(/Ana Perez/)).toBeNull();
    expect(screen.queryByText("Organizacion Otra")).toBeNull();
  });
});
