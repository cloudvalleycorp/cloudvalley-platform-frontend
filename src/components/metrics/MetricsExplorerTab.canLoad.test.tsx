import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { MetricsExplorerTab } from "@/components/metrics/MetricsExplorerTab";
import type { MetricDef } from "@/lib/metrics";
import { periodKey, parsePeriodString } from "@/lib/metricPeriod";
import { lastCompletePeriod } from "@/lib/variation";

const cac: MetricDef = {
  id: "m_cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money",
  source: null, source_connection_id: null, formula_expression: null, query: null, unit: null, formula: null,
  description: null, why_it_matters: null, benchmark: null, order_index: 0, metric_class: "custom",
  standard_key: null, currency: null, source_role: null,
};

const state = vi.hoisted(() => ({ financial: null as unknown, perms: null as unknown, readOnly: false }));

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useFinancialMetrics", () => ({ useFinancialMetrics: () => state.financial }));
vi.mock("@/hooks/useCompanySettings", () => ({
  useCompanySettings: () => ({ settings: { number_format: "es", timezone: null }, isLoading: false }),
}));
vi.mock("@/hooks/useMemberNames", () => ({ useMemberNames: () => () => null }));
vi.mock("@/hooks/useMemberPermissions", () => ({ useMemberPermissions: () => ({ permissions: state.perms, loading: false }) }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ({ readOnly: state.readOnly }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user_id: "u1" }) }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/components/metrics/AnnualGrid", () => ({
  AnnualGrid: ({ onInfo, inputDefs }: { onInfo: (m: MetricDef) => void; inputDefs: MetricDef[] }) => (
    <button type="button" onClick={() => onInfo(inputDefs[0])}>abrir ficha</button>
  ),
}));
vi.mock("@/components/metrics/InputsPanel", () => ({ InputsPanel: () => null }));
vi.mock("@/components/metrics/CalculatedMetricsGrid", () => ({ CalculatedMetricsGrid: () => null }));
vi.mock("@/components/metrics/MetricPropertyPanel", () => ({ MetricPropertyPanel: () => null }));
vi.mock("@/components/metrics/MetricsManager", () => ({ MetricsManager: () => null }));

function mountAsMember() {
  render(
    <MemoryRouter initialEntries={["/metrics?tab=explorer"]}>
      <MetricsExplorerTab companyId="c1" isOwner={false} navigate={vi.fn()} rawFields={[]} onDataChanged={() => {}} />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole("button", { name: "abrir ficha" }));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  state.readOnly = false;
  state.perms = { edit_values: false };
  const closed = parsePeriodString(lastCompletePeriod());
  state.financial = {
    loading: false, refreshing: false, notEnabled: false, metrics: [cac],
    entries: { m_cac: { [periodKey(closed.m, closed.y)]: 10 } },
    privacy: {}, fundRequired: [], recordIds: {}, recordIdsByCurrency: {}, inputKeyByMetricId: {}, currencies: {},
    valuesByCurrency: {}, recordMeta: {}, logs: [], loadingLogs: false, togglePrivacy: vi.fn(), reload: vi.fn(), refresh: vi.fn(),
  };
});

describe("Ficha de métrica: quién puede cargar valores (C1)", () => {
  it("un miembro sin el interruptor de corregir igual ve 'Carga más meses' (cargar solo exige pertenecer a la startup)", () => {
    mountAsMember();
    expect(screen.getByText(/Carga más meses para ver la evolución\./)).toBeInTheDocument();
  });

  it("en solo lectura no se ofrece cargar", () => {
    state.readOnly = true;
    mountAsMember();
    expect(screen.getByText(/La evolución aparece cuando haya más meses\./)).toBeInTheDocument();
  });

  it("con la carga manual pausada no se ofrece cargar", () => {
    state.financial = { ...(state.financial as Record<string, unknown>), notEnabled: true };
    mountAsMember();
    expect(screen.getByText(/La evolución aparece cuando haya más meses\./)).toBeInTheDocument();
  });
});
