import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Admin from "@/pages/Admin";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><Admin /></MemoryRouter>
    </QueryClientProvider>,
  );

describe("AUD-189: Ecosistema CloudValley y la sesión vencida o sin permiso", () => {
  it("un 401 en los indicadores lleva a /login", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => (String(u).includes("list-platform-kpis") ? json({}, 401) : json({ events: [], statuses: [], connections: [] })));
    renderPage();
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });

  it("un 403 en los indicadores no ofrece Reintentar", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => (String(u).includes("list-platform-kpis") ? json({}, 403) : json({ events: [], statuses: [], connections: [] })));
    renderPage();
    await screen.findByText("No pudimos cargar los indicadores.");
    expect(screen.getByText(/no tiene permiso/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reintentar carga|^Reintentar$/ })).toBeNull();
  });

  it("un 500 en los indicadores ofrece Reintentar", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => (String(u).includes("list-platform-kpis") ? json({}, 500) : json({ events: [], statuses: [], connections: [] })));
    renderPage();
    await screen.findByText("No pudimos cargar los indicadores.");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
