import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FundMetricRequirements from "@/pages/FundMetricRequirements";

// Un fallo al cargar los requisitos no es "todavía no has pedido nada": se avisa y se puede reintentar.
const req = vi.hoisted(() => ({ retry: vi.fn(), status: 500 as number | null }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"],
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: [], loading: false, isError: true, errorStatus: req.status, retry: req.retry }),
  useMetricRequirementMutations: () => ({ upsertRequirement: vi.fn(), setMandatory: vi.fn(), deleteRequirement: vi.fn(), saving: false }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [] }) }));
vi.mock("@/hooks/useSegments", () => ({
  useSegments: () => ({ segments: [], loading: false }),
  useSegmentMutations: () => ({ upsertSegment: vi.fn(), deleteSegment: vi.fn(), saving: false }),
}));

const renderIt = (url = "/requisitos") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <FundMetricRequirements />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Requisitos del fondo: error de carga", () => {
  it("muestra el aviso con Reintentar y no el estado vacío", () => {
    req.status = 500; req.retry.mockClear();
    renderIt();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los requisitos.");
    expect(screen.queryByText(/Todavía no le has pedido nada/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(req.retry).toHaveBeenCalledTimes(1);
  });
  it("el título es Requisitos, sin el prefijo Gestión, y Segmentos con ?tab=segments (INV-17)", () => {
    req.status = 500;
    const { unmount } = renderIt();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Requisitos$/);
    unmount();
    renderIt("/requisitos?tab=segments");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Segmentos$/);
    expect(screen.queryByText(/Gestión/)).toBeNull();
  });
  it("con 403 explica el permiso", () => {
    req.status = 403;
    renderIt();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu usuario no tiene permiso para verlo.");
  });
});
