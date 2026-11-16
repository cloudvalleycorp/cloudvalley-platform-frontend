import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Plan from "@/pages/Plan";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const fetchMock = vi.fn();

function Probe() {
  const l = useLocation();
  return <p data-testid="loc">{l.pathname + l.search}</p>;
}

const renderPlan = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/plan"]}>
        <Probe />
        <Routes>
          <Route path="/plan" element={<Plan />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Tu plan sin startup ni fondo (D106)", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("startup: explica que el plan es de la startup, sin pedir get-plan ni ofrecer Reintentar", () => {
    auth.v = { user: { id: "u" }, loading: false, role: "user", company_id: null, fund_id: null, company_name: null };
    renderPlan();
    expect(screen.getByText("El plan es de la startup, no de tu cuenta. Todavía no formas parte de una startup.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reintentar/i })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/Crear mi/)).toBeNull();
    expect(screen.getByRole("link", { name: "Hablar con el equipo" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
    fireEvent.click(screen.getByRole("button", { name: "Unirme con un código" }));
    expect(screen.getByTestId("loc")).toHaveTextContent("/dashboard?unirme=1");
  });

  it("fondo: texto del fondo, sin pedir el plan", () => {
    auth.v = { user: { id: "u" }, loading: false, role: "investor", company_id: null, fund_id: null };
    renderPlan();
    expect(screen.getByText("El plan es del fondo, no de tu cuenta. Todavía no formas parte de un fondo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unirme con un código" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
