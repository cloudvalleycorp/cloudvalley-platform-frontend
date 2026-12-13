import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { MetricRequirement } from "@/lib/metricRequirements";

const base: MetricRequirement = {
  requirement_id: "r1", fund_id: "f1", fund_name: "Fondo", name: "Revenue", description: null, why_it_matters: null,
  unit: "USD", value_type: "money", periodicity: "monthly", mandatory: false, effective_from: null,
  target_startup_ids: null, metric_class: "custom", standard_key: null, target_value: null, target_operator: null,
  created_by_name: null, created_at: null,
};
const state = { rows: [] as MetricRequirement[], saving: false };

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, isOrgViewer: true, fund_id: "f1", portfolio_company_ids: [], portfolio_company_names: [], email: "a@b.c",
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: state.rows, loading: false }),
  useMetricRequirementMutations: () => ({ upsertRequirement: vi.fn(), setMandatory: vi.fn(), deleteRequirement: vi.fn(), saving: state.saving }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [], loading: false }) }));
vi.mock("@/hooks/useSegments", () => ({
  useSegments: () => ({ segments: [], loading: false }),
  useSegmentMutations: () => ({ upsertSegment: vi.fn(), deleteSegment: vi.fn(), saving: false }),
}));

import FundMetricRequirements from "./FundMetricRequirements";

function renderPage() {
  return render(<MemoryRouter><FundMetricRequirements /></MemoryRouter>);
}

describe("FundMetricRequirements: estado obligatorio (INV-58)", () => {
  it("la etiqueta es fija: un requisito opcional deja el interruptor apagado y no muestra ninguna insignia", () => {
    state.rows = [{ ...base, mandatory: false }];
    renderPage();
    const sw = screen.getByRole("switch", { name: "Obligatorio" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getAllByText("Obligatorio")).toHaveLength(1);
    expect(screen.queryByText("Opcional")).toBeNull();
  });

  it("un requisito obligatorio tiene el interruptor encendido y el estado no se repite en una insignia", () => {
    state.rows = [{ ...base, mandatory: true }];
    renderPage();
    expect(screen.getByRole("switch", { name: "Obligatorio" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("Obligatorio")).toHaveLength(1);
  });

  it("la ayuda del interruptor depende del estado", () => {
    state.rows = [{ ...base, mandatory: true }];
    const { unmount } = renderPage();
    expect(screen.getByRole("switch", { name: "Obligatorio" })).toHaveAccessibleDescription("La startup tiene que cargarlo en cada período.");
    unmount();
    state.rows = [{ ...base, mandatory: false }];
    renderPage();
    expect(screen.getByRole("switch", { name: "Obligatorio" })).toHaveAccessibleDescription("La startup puede dejarlo vacío.");
  });

  it("el menú de la fila se alinea con la fila del interruptor, no con su ayuda", () => {
    state.rows = [{ ...base, mandatory: true }];
    renderPage();
    const menu = screen.getByRole("button", { name: "Más acciones para Revenue" });
    const box = menu.parentElement as HTMLElement;
    expect(box).toContainElement(screen.getByRole("switch", { name: "Obligatorio" }));
    expect(box.className).toContain("items-start");
    expect(box.className).not.toContain("items-center");
    expect(menu.className).toContain("shrink-0");
  });

  it("mientras se guarda un cambio el interruptor queda deshabilitado", () => {
    state.saving = true;
    state.rows = [{ ...base, mandatory: true }];
    renderPage();
    expect(screen.getByRole("switch", { name: "Obligatorio" })).toBeDisabled();
    state.saving = false;
  });
});
