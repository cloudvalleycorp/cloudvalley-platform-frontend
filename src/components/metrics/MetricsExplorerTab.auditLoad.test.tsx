import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { toast } from "sonner";

import { MetricsExplorerTab } from "@/components/metrics/MetricsExplorerTab";
import type { MetricDef } from "@/lib/metrics";

function def(p: Partial<MetricDef> & { id: string; name: string }): MetricDef {
  return {
    category: "revenue",
    metric_type: "input",
    input_key: null,
    value_type: "count",
    source: null,
    source_connection_id: null,
    formula_expression: null,
    query: null,
    unit: null,
    formula: null,
    description: null,
    why_it_matters: null,
    benchmark: null,
    order_index: 0,
    metric_class: "custom",
    standard_key: null,
    currency: null,
    source_role: null,
    ...p,
  };
}

const a = def({ id: "m_a", name: "Clientes", input_key: "a" });
const b = def({ id: "m_b", name: "Usuarios", input_key: "b" });
const c = def({ id: "m_c", name: "Pedidos", input_key: "c" });

const financial = vi.hoisted(() => ({ value: null as unknown }));
const batch = vi.hoisted(() => ({ result: null as unknown }));

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useFinancialMetrics", () => ({ useFinancialMetrics: () => financial.value }));
vi.mock("@/hooks/useCompanySettings", () => ({
  useCompanySettings: () => ({ settings: { number_format: "es", timezone: null, base_currency: "USD" }, isLoading: false }),
}));
vi.mock("@/hooks/useMemberNames", () => ({ useMemberNames: () => () => null }));
vi.mock("@/hooks/useMemberPermissions", () => ({ useMemberPermissions: () => ({ permissions: null, loading: false }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user_id: "u1" }) }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/components/metrics/AnnualGrid", () => ({
  AnnualGrid: ({ onSaveBatch }: { onSaveBatch: (c: unknown[]) => Promise<unknown> }) => (
    <button
      onClick={async () => {
        batch.result = await onSaveBatch([
          { metricId: "m_a", year: 2026, month: 1, value: 10 },
          { metricId: "m_b", year: 2026, month: 1, value: 1500 },
          { metricId: "m_c", year: 2026, month: 1, value: 3 },
        ]);
      }}
    >
      guardar lote
    </button>
  ),
}));
vi.mock("@/components/metrics/InputsPanel", () => ({ InputsPanel: () => <div>panel de carga</div> }));
vi.mock("@/components/metrics/CalculatedMetricsGrid", () => ({ CalculatedMetricsGrid: () => null }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({ MetricInfoSheet: () => null }));
vi.mock("@/components/metrics/MetricPropertyPanel", () => ({ MetricPropertyPanel: () => null }));
vi.mock("@/components/metrics/MetricsManager", () => ({ MetricsManager: () => null }));

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function renderExplorer() {
  render(
    <MemoryRouter initialEntries={["/metrics?tab=explorer&view=annual"]}>
      <MetricsExplorerTab companyId="c1" isOwner navigate={vi.fn()} rawFields={[]} onOpenAssistant={() => {}} onDataChanged={() => {}} />
      <Where />
    </MemoryRouter>
  );
}

const base = {
  loading: false,
  refreshing: false,
  notEnabled: false,
  metrics: [a, b, c],
  entries: {},
  privacy: {},
  fundRequired: [],
  recordIds: {},
  recordIdsByCurrency: {},
  inputKeyByMetricId: { m_a: "a", m_b: "b", m_c: "c" },
  currencies: {},
  valuesByCurrency: {},
  recordMeta: {},
  logs: [],
  loadingLogs: false,
  togglePrivacy: vi.fn(),
  reload: vi.fn(),
  refresh: vi.fn(),
  retry: vi.fn(),
  applyLocalEntry: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  batch.result = null;
  financial.value = { ...base };
});

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

describe("AUD-166 y AUD-170: el Explorador no arma un estado falso si fallan las métricas o la privacidad", () => {
  it("con error de carga muestra el aviso con Reintentar y no las métricas ni la carga", () => {
    financial.value = { ...base, metrics: [], isError: true, errorStatus: 500 };
    renderExplorer();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tus métricas.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect((base.retry as ReturnType<typeof vi.fn>)).toHaveBeenCalled();
    expect(screen.queryByText("guardar lote")).toBeNull();
  });

  it("con 401 va a /login conservando el destino en ?next=", async () => {
    const loc = stubLocation("/metrics", "?tab=explorer&view=annual");
    try {
      financial.value = { ...base, metrics: [], isError: true, errorStatus: 401 };
      renderExplorer();
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/metrics?tab=explorer&view=annual")}`));
      expect(loc.assign).toHaveBeenCalledTimes(1);
    } finally { loc.restore(); }
  });
});

describe("AUD-241: la grilla anual solo da por guardado lo que el servidor aceptó", () => {
  it("lote de 3 con 1 rechazado: solo 2 se pintan y se cuentan, el rechazado vuelve como pendiente", async () => {
    const submitValuesDetailed = vi.fn(async () => ({
      ok: true,
      rejected: ["b"],
      rejectedDetails: [{ inputKey: "b", label: "Usuarios de ene 2026", reason: "invalid", message: "Usuarios de ene 2026: no se guardó." }],
    }));
    financial.value = { ...base, submitValuesDetailed, submitValues: vi.fn(async () => true) };
    renderExplorer();
    fireEvent.click(screen.getByText("guardar lote"));
    await waitFor(() => expect(batch.result).not.toBeNull());
    const applied = (base.applyLocalEntry as ReturnType<typeof vi.fn>).mock.calls.map((x) => x[0]);
    expect(applied.sort()).toEqual(["m_a", "m_c"]);
    expect(batch.result).toEqual([{ metricId: "m_b", month: 1 }]);
    // E: un solo aviso con el rechazo y ningún éxito parcial.
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("A: tras guardar algo refresca para que recordIds quede al día", async () => {
    const submitValuesDetailed = vi.fn(async () => ({ ok: true, rejected: [], rejectedDetails: [] }));
    financial.value = { ...base, submitValuesDetailed, submitValues: vi.fn(async () => true) };
    renderExplorer();
    fireEvent.click(screen.getByText("guardar lote"));
    await waitFor(() => expect(batch.result).not.toBeNull());
    expect(base.refresh).toHaveBeenCalled();
  });

  it("E: varios rechazos dan UN aviso con la lista", async () => {
    const d = (k: string, label: string) => ({ inputKey: k, label, reason: "invalid", message: label });
    const submitValuesDetailed = vi.fn(async () => ({
      ok: true,
      rejected: ["a", "b", "c"],
      rejectedDetails: [d("a", "Clientes de ene 2026"), d("b", "Usuarios de ene 2026"), d("c", "Pedidos de ene 2026")],
    }));
    financial.value = { ...base, submitValuesDetailed, submitValues: vi.fn(async () => true) };
    renderExplorer();
    fireEvent.click(screen.getByText("guardar lote"));
    await waitFor(() => expect(batch.result).not.toBeNull());
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect((toast.error as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(
      "No se guardaron 3 valores: Clientes de ene 2026, Usuarios de ene 2026, Pedidos de ene 2026."
    );
    expect(base.refresh).not.toHaveBeenCalled();
  });
});
