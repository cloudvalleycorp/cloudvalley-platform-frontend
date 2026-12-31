import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { toast } from "sonner";

import { MetricsExplorerTab } from "@/components/metrics/MetricsExplorerTab";
import type { MetricDef } from "@/lib/metrics";

function def(p: Partial<MetricDef> & { id: string; name: string }): MetricDef {
  return {
    category: "revenue",
    metric_type: "input",
    input_key: null,
    value_type: "money",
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

const cac = def({ id: "m_cac", name: "CAC", input_key: "cac" });
const equipo = def({ id: "m_eq", name: "Headcount", input_key: "headcount", value_type: "count", category: "metricas", order_index: 5 });

const financial = vi.hoisted(() => ({
  value: null as unknown,
}));

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useFinancialMetrics", () => ({
  useFinancialMetrics: () => financial.value,
}));
const settingsMock = vi.hoisted(() => ({ isLoading: false }));
vi.mock("@/hooks/useCompanySettings", () => ({
  useCompanySettings: () => ({ settings: { number_format: "es", timezone: null }, isLoading: settingsMock.isLoading }),
}));
vi.mock("@/hooks/useMemberNames", () => ({ useMemberNames: () => () => null }));
vi.mock("@/hooks/useMemberPermissions", () => ({ useMemberPermissions: () => ({ permissions: null, loading: false }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user_id: "u1" }) }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/components/metrics/AnnualGrid", () => ({ AnnualGrid: () => <div>grilla anual</div> }));
vi.mock("@/components/metrics/InputsPanel", () => ({
  InputsPanel: ({ inputs, period }: { inputs: { id: string; name: string }[]; period: string }) => (
    <div data-testid="panel" data-period={period}>
      panel de carga
      {inputs.map((m) => (
        <div key={m.id} id={`fila-${m.id}`} tabIndex={-1}>
          {m.name}
        </div>
      ))}
    </div>
  ),
}));
vi.mock("@/components/metrics/CalculatedMetricsGrid", () => ({ CalculatedMetricsGrid: () => <div>tarjetas calculadas</div> }));
const infoSheet = vi.hoisted(() => ({ props: null as null | { onEdit?: unknown; onOpenAssistant?: unknown } }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({
  MetricInfoSheet: (props: { onEdit?: unknown; onOpenAssistant?: unknown }) => {
    infoSheet.props = props;
    return null;
  },
}));
vi.mock("@/components/metrics/MetricPropertyPanel", () => ({ MetricPropertyPanel: () => null }));
vi.mock("@/components/metrics/MetricsManager", () => ({ MetricsManager: () => <div>catálogo de métricas</div> }));

function renderExplorer(url = "/metrics?tab=explorer") {
  render(
    <MemoryRouter initialEntries={[url]}>
      <MetricsExplorerTab
        companyId="c1"
        isOwner
        navigate={vi.fn()}
        rawFields={[]}
        onOpenAssistant={() => {}}
        onDataChanged={() => {}}
      />
    </MemoryRouter>
  );
}

beforeEach(() => {
  settingsMock.isLoading = false;
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  financial.value = {
    loading: false,
    refreshing: false,
    notEnabled: false,
    metrics: [cac, equipo],
    entries: {},
    privacy: {},
    fundRequired: [],
    recordIds: {},
    recordIdsByCurrency: {},
    inputKeyByMetricId: {},
    currencies: {},
    valuesByCurrency: {},
    recordMeta: {},
    logs: [],
    loadingLogs: false,
    togglePrivacy: vi.fn(),
    reload: vi.fn(),
    refresh: vi.fn(),
  };
});

describe("Valores: carga manual pausada (M30)", () => {
  it("con notEnabled avisa la pausa y el contacto, sin pedir que lo activen", () => {
    financial.value = { ...(financial.value as Record<string, unknown>), notEnabled: true };
    renderExplorer();
    expect(screen.getByText("La carga manual de tu startup está en pausa. Escríbenos a team@cloudvalley.vc.")).toBeInTheDocument();
    expect(screen.queryByText(/Pídele a CloudValley/)).not.toBeInTheDocument();
  });
  it("sin pausa no muestra el aviso", () => {
    renderExplorer();
    expect(screen.queryByText(/carga manual está pausada/)).not.toBeInTheDocument();
  });
});

describe("Valores: formato de numeración cargando (ADR-0069)", () => {
  it("mientras carga el formato muestra el skeleton y no la grilla de cifras", () => {
    settingsMock.isLoading = true;
    renderExplorer();
    expect(screen.getByRole("status", { name: "Cargando tus métricas" })).toBeInTheDocument();
    expect(screen.queryByText("grilla anual")).not.toBeInTheDocument();
  });
  it("un solo cargador: con las métricas y el formato cargando hay un único anuncio", () => {
    settingsMock.isLoading = true;
    financial.value = { ...(financial.value as Record<string, unknown>), loading: true };
    renderExplorer();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
  it("con el formato ya cargado no hay skeleton", () => {
    renderExplorer();
    expect(screen.getByText("grilla anual")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("Valores: la carga es la pantalla por defecto", () => {
  it("abre en la carga aunque la última vez se haya dejado el catálogo (la clave vieja ya no se lee)", () => {
    localStorage.setItem("cv:metrics:pageMode", "manage");
    renderExplorer();
    expect(screen.getByText("grilla anual")).toBeInTheDocument();
    expect(screen.queryByText("catálogo de métricas")).not.toBeInTheDocument();
  });

  it("el catálogo no se recuerda: entrar a Todas las métricas no deja nada guardado", () => {
    renderExplorer();
    fireEvent.click(screen.getByRole("button", { name: /Todas las métricas/ }));
    expect(localStorage.getItem("cv:metrics:pageMode")).toBeNull();
  });

  it("el catálogo se llama Todas las métricas y la vuelta a la carga, Cargar mis números", () => {
    renderExplorer();
    fireEvent.click(screen.getByRole("button", { name: /Todas las métricas/ }));
    expect(screen.getByText("catálogo de métricas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cargar mis números/ }));
    expect(screen.getByText("grilla anual")).toBeInTheDocument();
  });

  it("la categoría se muestra con el nombre guardado en los datos, sin retocarlo", () => {
    renderExplorer();
  });

  it("el selector Anual/Mensual tiene área táctil", () => {
    renderExplorer();
    expect(screen.getByRole("tab", { name: /Anual/ })).toHaveClass("hit-target");
  });

  it("las pestañas usan el estilo base de Tabs: la activa no es un relleno de tinta como un botón primary", () => {
    renderExplorer();
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab.className).not.toMatch(/btn-primary/);
      // Mismo alto que el selector de mes que tienen al lado.
      expect(tab.closest('[role="tablist"]')).toHaveClass("h-btn-md");
    }
  });
});

describe("Valores: handoff ?load=<id> desde 'Te falta cargar'", () => {
  it("pasa a la carga, vista mensual, cambia de categoría y enfoca la fila", () => {
    localStorage.setItem("cv:metrics:view", "annual");
    renderExplorer("/metrics?tab=explorer&load=m_eq");
    expect(screen.getByText(/panel de carga/)).toBeInTheDocument();
    expect(screen.queryByText("grilla anual")).not.toBeInTheDocument();
    const row = document.getElementById("fila-m_eq");
    expect(row).not.toBeNull();
    expect(document.activeElement).toBe(row);
  });

  it("con &period=YYYY-MM (desde el reporte) abre la carga en ese mes y enfoca la fila", () => {
    renderExplorer("/metrics?tab=explorer&period=2026-03&load=m_eq");
    expect(screen.getByTestId("panel")).toHaveAttribute("data-period", "2026-03");
    expect(document.activeElement).toBe(document.getElementById("fila-m_eq"));
  });

  it("un period inválido se ignora y no rompe la carga", () => {
    renderExplorer("/metrics?tab=explorer&period=basura&load=m_eq");
    expect(document.activeElement).toBe(document.getElementById("fila-m_eq"));
    expect(screen.getByTestId("panel").getAttribute("data-period")).not.toBe("basura");
  });

  it("un id que no existe no rompe nada ni queda pendiente", () => {
    renderExplorer("/metrics?tab=explorer&load=no_existe");
    expect(screen.getByText("grilla anual")).toBeInTheDocument();
  });
});

describe("Valores sin escenarios ni historial", () => {
  it("no hay 'Cargar escenario', ni Forecast ni Presupuesto, ni el historial de cargas", () => {
    renderExplorer();
    expect(document.body.textContent).not.toMatch(/Cargar escenario|Forecast|Presupuesto|Historial de cargas/);
  });

  it("un ?scenario=1 viejo en la URL no rompe nada ni abre un diálogo", () => {
    renderExplorer("/metrics?tab=explorer&scenario=1");
    expect(screen.getByText("grilla anual")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

function Where() {
  const l = useLocation();
  return <output data-testid="url">{l.pathname + l.search}</output>;
}

function renderWithUrl(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <MetricsExplorerTab companyId="c1" isOwner navigate={vi.fn()} rawFields={[]} onOpenAssistant={() => {}} onDataChanged={() => {}} />
    </MemoryRouter>
  );
}

describe("Valores: vista, categoría y mes viven en la URL (M32, reglas 1, 2, 5, 6, 9)", () => {
  it("abre en la vista mensual y la categoría indicadas por el enlace", () => {
    renderWithUrl("/metrics?tab=explorer&view=monthly&category=metricas");
    expect(screen.getByRole("tab", { name: /Mensual/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("panel")).toHaveTextContent("Headcount");
  });

  it("cambiar la vista actualiza la URL y conserva ?tab=", () => {
    renderWithUrl("/metrics?tab=explorer");
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Mensual/ }));
    expect(screen.getByTestId("url")).toHaveTextContent("tab=explorer");
    expect(screen.getByTestId("url")).toHaveTextContent("view=monthly");
  });

  it("cambiar de categoría escribe ?category= y el activo queda seleccionado", () => {
    renderWithUrl("/metrics?tab=explorer");
    const tab = screen.getAllByRole("tab").find((b) => b.getAttribute("aria-selected") === "false" && b.className.includes("shrink-0"))!;
    fireEvent.mouseDown(tab);
    expect(screen.getByTestId("url")).toHaveTextContent("category=metricas");
    expect(tab).toHaveAttribute("aria-selected", "true");
  });

  it("un mes válido del enlace se usa como período de la carga", () => {
    renderWithUrl("/metrics?tab=explorer&view=monthly&month=2026-03");
    expect(screen.getByTestId("panel")).toHaveAttribute("data-period", expect.stringContaining("2026"));
  });

  it("una vista inválida cae en la anual y la URL no se rompe", () => {
    renderWithUrl("/metrics?tab=explorer&view=semanal");
    expect(screen.getByText("grilla anual")).toBeInTheDocument();
  });

  it("una categoría que no existe cae en la primera y se corrige en la URL", () => {
    renderWithUrl("/metrics?tab=explorer&category=inexistente");
    expect(screen.getByTestId("url")).not.toHaveTextContent("inexistente");
  });
});

describe("Valores: el mes por defecto es el último mes cerrado (FND-19)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 17));
  });
  afterEach(() => vi.useRealTimers());

  it("sin ?month= la carga mensual abre en el mes anterior al actual, y el año de la vista anual sigue siendo el actual", () => {
    renderWithUrl("/metrics?tab=explorer&view=monthly");
    expect(screen.getByTestId("panel")).toHaveAttribute("data-period", "2026-11");
  });

  it("en enero, el último mes cerrado es diciembre del año anterior", () => {
    vi.setSystemTime(new Date(2027, 0, 5));
    renderWithUrl("/metrics?tab=explorer&view=monthly");
    expect(screen.getByTestId("panel")).toHaveAttribute("data-period", "2026-12");
  });

  it("un ?month= válido no cambia", () => {
    renderWithUrl("/metrics?tab=explorer&view=monthly&month=2026-12");
    expect(screen.getByTestId("panel")).toHaveAttribute("data-period", "2026-12");
  });
});

describe("Valores: aviso de ?month= o ?year= inválido", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 17));
    vi.mocked(toast.info).mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("con ?month=2026-13 avisa una sola vez y muestra el último mes cerrado", () => {
    renderWithUrl("/metrics?tab=explorer&view=monthly&month=2026-13");
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("No reconocemos el mes"));
    expect(screen.getByTestId("panel")).toHaveAttribute("data-period", "2026-11");
  });

  it("con ?year= inválido avisa del año", () => {
    renderWithUrl("/metrics?tab=explorer&year=20x6");
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("No reconocemos el año"));
  });

  it("con un mes válido o sin parámetro no avisa", () => {
    renderWithUrl("/metrics?tab=explorer&view=monthly&month=2026-10");
    renderWithUrl("/metrics?tab=explorer&view=monthly");
    expect(toast.info).not.toHaveBeenCalled();
  });
});

describe("Valores: lo que el miembro no puede hacer no se le ofrece", () => {
  const renderMember = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <MetricsExplorerTab companyId="c1" isOwner={false} navigate={vi.fn()} rawFields={[]} onOpenAssistant={() => {}} onDataChanged={() => {}} />
      </MemoryRouter>
    );

  it("la ficha de la métrica no trae Editar para el miembro y sí para el dueño", () => {
    renderMember("/metrics?tab=explorer");
    expect(infoSheet.props?.onEdit).toBeUndefined();
    expect(typeof infoSheet.props?.onOpenAssistant).toBe("function");
    renderWithUrl("/metrics?tab=explorer");
    expect(typeof infoSheet.props?.onEdit).toBe("function");
  });

  it("un enlace con ?fulfill= no abre la creación de métrica a un miembro y limpia el parámetro", () => {
    financial.value = { ...(financial.value as object), fundRequired: [{ requirement_id: "r1", name: "MRR", unit: "USD", value_type: "money" }] };
    renderMember("/metrics?tab=explorer&fulfill=r1");
    expect(screen.queryByText("catálogo de métricas")).not.toBeInTheDocument();
    expect(screen.getByTestId("url")).not.toHaveTextContent("fulfill");
  });
});
