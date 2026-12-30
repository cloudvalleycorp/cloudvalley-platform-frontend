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

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(() => "t1"), success: vi.fn(), dismiss: vi.fn() } }));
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


const ok = { ok: true, rejected: [] as string[], rejectedDetails: [] as unknown[] };

describe("grilla anual: bucle value_exists con list-records caído", () => {
  it("el record_id del value_exists se usa en el siguiente Guardar para corregir, sin repetir el rechazo", async () => {
    const submitValuesDetailed = vi.fn(async () => ({
      ok: true,
      rejected: ["a"],
      rejectedDetails: [{ inputKey: "a", label: "Clientes de ene 2026", reason: "value_exists", message: "ya existe", recordId: "rec_a" }],
    }));
    const correctValue = vi.fn(async (..._args: unknown[]) => true);
    financial.value = { ...base, recordsFailed: true, submitValuesDetailed, correctValue, removeValue: vi.fn(), refresh: vi.fn() };
    renderExplorer();
    fireEvent.click(screen.getByText("guardar lote"));
    await waitFor(() => expect(batch.result).not.toBeNull());
    expect(correctValue).not.toHaveBeenCalled();
    batch.result = null;
    fireEvent.click(screen.getByText("guardar lote"));
    await waitFor(() => expect(batch.result).not.toBeNull());
    expect(correctValue).toHaveBeenCalledTimes(1);
    expect(correctValue.mock.calls[0][1]).toBe("a");
    expect(correctValue.mock.calls[0][3]).toMatchObject({ recordId: "rec_a" });
  });
});

describe("grilla anual: un solo aviso y una sola recarga por lote", () => {
  it("el error de una corrección va al aviso único con el conteo y se recarga una vez", async () => {
    const correctValue = vi.fn(async (_p: string, key: string, _v: number, opts: { onError?: (m: string) => void }) => {
      if (key === "a") {
        if (opts.onError) opts.onError("No pudimos corregir el valor.");
        else toast.error("No pudimos corregir el valor.");
        return false;
      }
      return true;
    });
    const submitValuesDetailed = vi.fn(async () => ok);
    const refresh = vi.fn(async () => true);
    financial.value = {
      ...base,
      recordIds: { "2026-01": { a: "r_a", b: "r_b" } },
      submitValuesDetailed,
      correctValue,
      removeValue: vi.fn(),
      refresh,
    };
    renderExplorer();
    fireEvent.click(screen.getByText("guardar lote"));
    await waitFor(() => expect(batch.result).not.toBeNull());
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect((toast.error as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("2 guardados, 1 sin guardar. No pudimos corregir el valor.");
    // A 390 px el aviso abajo tapaba "Guardar cambios" y "Descartar": va arriba, bajo el encabezado, dura 20 s y se cierra con un Button del sistema.
    const opts = (toast.error as ReturnType<typeof vi.fn>).mock.calls[0][1] as { position: string; duration: number; style: object; action: { props: { children: string; variant: string; onClick: () => void } } };
    expect(opts).toMatchObject({ position: "top-center", style: { marginTop: "var(--app-header-h)" } });
    expect(opts.duration).toBeGreaterThanOrEqual(15000);
    expect(opts.action.props.children).toBe("Cerrar");
    expect(opts.action.props.variant).toBe("secondary");
    opts.action.props.onClick();
    expect(toast.dismiss).toHaveBeenCalled();
    expect(((toast.error as ReturnType<typeof vi.fn>).mock.calls[0][1] as { duration: number }).duration).toBeGreaterThanOrEqual(15000);
    expect(toast.success).not.toHaveBeenCalled();
    for (const call of correctValue.mock.calls) expect((call as unknown[])[3]).toMatchObject({ skipRefresh: true });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
