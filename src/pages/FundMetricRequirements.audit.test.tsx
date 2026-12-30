import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { MetricRequirement } from "@/lib/metricRequirements";

const base: MetricRequirement = {
  requirement_id: "r1", fund_id: "f1", fund_name: "Fondo", name: "Margen", description: "Algo", why_it_matters: "Porque sí",
  unit: "pct", value_type: "percentage", periodicity: "monthly", mandatory: false, effective_from: null,
  target_startup_ids: null, metric_class: "custom", standard_key: null, target_value: 10, target_operator: "gte",
  created_by_name: null, created_at: null,
};
const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  segments: { segments: [] as unknown[], loading: false, isError: false, errorStatus: null as number | null, retry: vi.fn() },
}));
const upsert = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u" }, loading: false, isOrgViewer: true, fund_id: "f1", portfolio_company_ids: [], portfolio_company_names: [], email: "a@b.c" }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: state.rows, loading: false }),
  useMetricRequirementMutations: () => ({ upsertRequirement: upsert, setMandatory: vi.fn(), deleteRequirement: vi.fn(), saving: false }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [], loading: false }) }));
vi.mock("@/hooks/useSegments", () => ({
  useSegments: () => state.segments,
  useSegmentMutations: () => ({ upsertSegment: vi.fn(), deleteSegment: vi.fn(), saving: false }),
}));

import FundMetricRequirements from "./FundMetricRequirements";

const renderPage = (url = "/requisitos") => render(<MemoryRouter initialEntries={[url]}><FundMetricRequirements /></MemoryRouter>);
const openMenu = (name: string) => fireEvent.keyDown(screen.getByRole("button", { name: `Más acciones para ${name}` }), { key: "Enter" });

beforeEach(() => {
  upsert.mockReset();
  upsert.mockResolvedValue(null);
  state.rows = [base];
  state.segments = { segments: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
});

describe("FundMetricRequirements: auditoría de estados", () => {
  it("AUD-421: un requisito obligatorio sin cobertura no dice '0 al día'", () => {
    state.rows = [{ ...base, mandatory: true }];
    renderPage();
    expect(screen.getByText(/Cobertura sin dato/)).toBeInTheDocument();
    expect(screen.queryByText(/0\/\d+ al día/)).not.toBeInTheDocument();
  });

  it("AUD-420: si fallan los segmentos avisa con Reintentar y no dice que no hay ninguno", () => {
    state.segments = { ...state.segments, isError: true, errorStatus: 500 };
    renderPage("/requisitos?tab=segments");
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los segmentos.");
    expect(screen.queryByText(/Todavía no has armado ningún segmento/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(state.segments.retry).toHaveBeenCalledTimes(1);
  });

  it("AUD-422: al vaciar descripción, por qué importa y meta, viajan como null", async () => {
    renderPage();
    openMenu("Margen");
    fireEvent.click(await screen.findByRole("menuitem", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    for (const label of ["Descripción", "Por qué importa"]) fireEvent.change(within(dialog).getByLabelText(label), { target: { value: "" } });
    fireEvent.change(within(dialog).getByLabelText(/Meta|Valor/i, { selector: "input" }), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Guardar/ }));
    expect(upsert).toHaveBeenCalledTimes(1);
    const body = upsert.mock.calls[0][0];
    expect(body.description).toBeNull();
    expect(body.why_it_matters).toBeNull();
    expect(body.target_value).toBeNull();
  });

  it("AUD-424: un requisito obligatorio ofrece 'Cambiar alcance' y uno opcional no", async () => {
    state.rows = [{ ...base, mandatory: true }];
    const { unmount } = renderPage();
    openMenu("Margen");
    fireEvent.click(await screen.findByRole("menuitem", { name: /Cambiar alcance/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    unmount();
    state.rows = [{ ...base, mandatory: false }];
    renderPage();
    openMenu("Margen");
    await screen.findByRole("menuitem", { name: /Editar/ });
    expect(screen.queryByRole("menuitem", { name: /Cambiar alcance/ })).not.toBeInTheDocument();
  });
});
