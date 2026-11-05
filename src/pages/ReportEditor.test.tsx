import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ReportEditor from "@/pages/ReportEditor";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: true }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: auth.is_owner, loading: false, user: { id: "u1" } }),
}));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: {}, skipped: [], loading: false, error: false, retry: vi.fn() }),
}));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("@/components/metrics/ReportSectionView", () => ({ ReportSectionView: () => <div>vista de sección</div> }));
vi.mock("@/components/metrics/UnitGroupCharts", () => ({ UnitGroupCharts: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("@/components/metrics/ReportAnalyticsSheet", () => ({ ReportAnalyticsSheet: () => null }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const CAC = {
  metric_id: "m_cac",
  name: "CAC",
  category: "revenue",
  metric_type: "input",
  input_key: "cac",
  formula_expression: null,
  unit: "USD",
  display_order: 1,
  active: true,
};
const MRR = { ...CAC, metric_id: "m_mrr", name: "MRR", input_key: "mrr", display_order: 2 };

const REPORT = {
  name: "Reporte de octubre",
  period: "2026-10",
  updated_at: "2026-10-30T10:00:00Z",
  published_version: null,
  has_unpublished_changes: false,
  sections: [
    { title: "Adquisición", subtitle: null, blocks: [{ metric_id: "m_cac" }, { metric_id: "m_mrr" }] },
    { title: "Resumen", subtitle: null, blocks: [{ metric_id: "m_cac" }] },
  ],
};

type Overrides = Partial<Record<"report" | "metrics" | "records" | "connections" | "shares", () => Response | Promise<Response>>>;

function mockFetch(over: Overrides = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = String(url).split("?")[0];
      calls.push(path);
      if (path.endsWith("/get-financial-report")) return (over.report ?? (() => json(REPORT)))();
      if (path.endsWith("/list-metrics")) return (over.metrics ?? (() => json({ metrics: [CAC, MRR] })))();
      if (path.endsWith("/list-records")) return (over.records ?? (() => json({ records: [] })))();
      if (path.endsWith("/list-connections")) return (over.connections ?? (() => json({ connections: [] })))();
      if (path.endsWith("/list-financial-report-shares")) return (over.shares ?? (() => json({ shares: [] })))();
      return json({});
    })
  );
  return calls;
}

function renderPage(path = "/reporting/r1") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/reporting/:reportId" element={<ReportEditor />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>
  );
}

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  auth.is_owner = true;
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ReportEditor: errores de carga", () => {
  it("solo un 404 dice que no se encontró el reporte", async () => {
    mockFetch({ report: () => json({}, 404) });
    renderPage();
    expect(await screen.findByText("No se encontró el reporte.")).toBeInTheDocument();
  });

  it("un 500 muestra error con Reintentar, no 'No se encontró'", async () => {
    mockFetch({ report: () => json({}, 500) });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar el reporte");
    expect(screen.queryByText("No se encontró el reporte.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("un error de red tampoco dice 'No se encontró'", async () => {
    mockFetch({ report: () => Promise.reject(new TypeError("network")) });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar el reporte");
    expect(screen.queryByText("No se encontró el reporte.")).not.toBeInTheDocument();
  });

  it("un 401 redirige a /login conservando el destino y no dice 'No se encontró'", async () => {
    mockFetch({ report: () => json({}, 401) });
    renderPage("/reporting/r1?modo=editar");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/login?next=${encodeURIComponent("/reporting/r1?modo=editar")}`));
    expect(screen.queryByText("No se encontró el reporte.")).not.toBeInTheDocument();
  });

  it("Reintentar vuelve a pedir el reporte y lo muestra", async () => {
    let n = 0;
    mockFetch({ report: () => (++n === 1 ? json({}, 500) : json(REPORT)) });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByLabelText("Adquisición")).toBeInTheDocument();
    expect(screen.queryByText(/No pudimos cargar/)).not.toBeInTheDocument();
  });

  it("si fallan las métricas o los valores avisa que lo que se ve puede estar incompleto", async () => {
    mockFetch({ metrics: () => json({}, 500), records: () => json({}, 500) });
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar las métricas, los valores cargados");
    expect(alert).toHaveTextContent("puede estar incompleto");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("si todo carga no hay aviso", async () => {
    mockFetch();
    renderPage();
    expect(await screen.findByLabelText("Adquisición")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("ReportEditor: miembro que no es dueño", () => {
  it("no pide los shares, no hay alerta y se abre en vista previa", async () => {
    auth.is_owner = false;
    const calls = mockFetch({ shares: () => json({ error: "No autorizado" }, 403 as number) });
    renderPage();
    expect((await screen.findAllByText("vista de sección")).length).toBe(2);
    expect(calls.some((c) => c.endsWith("/list-financial-report-shares"))).toBe(false);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Modo del reporte" })).not.toBeInTheDocument();
  });

  it("un 403 de list-connections no es una falla", async () => {
    auth.is_owner = false;
    mockFetch({ connections: () => json({}, 403) });
    renderPage();
    await screen.findAllByText("vista de sección");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("el dueño sí pide los shares y un 500 de shares avisa", async () => {
    const calls = mockFetch({ shares: () => json({}, 500) });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("con quién compartiste el reporte");
    expect(calls.some((c) => c.endsWith("/list-financial-report-shares"))).toBe(true);
  });
});

describe("ReportEditor: datos faltantes y carga manual", () => {
  it("una métrica repetida en dos secciones se cuenta y lista una sola vez, sin claves duplicadas", async () => {
    mockFetch();
    renderPage();
    expect(await screen.findByRole("heading", { name: "Para publicar faltan 2 datos" })).toBeInTheDocument();
    const list = screen.getAllByRole("listitem").filter((li) => /Cargar este dato/.test(li.textContent ?? ""));
    expect(list).toHaveLength(2);
    const dupWarnings = errorSpy.mock.calls.filter((c) => /same key|unique "key"/.test(String(c[0]) + String(c[1])));
    expect(dupWarnings).toHaveLength(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("'Cargar este dato' lleva a la carga manual con el período y la métrica", async () => {
    mockFetch();
    renderPage();
    await screen.findByRole("heading", { name: "Para publicar faltan 2 datos" });
    expect(screen.queryByText("Cargar en Fuentes")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Cargar este dato" })[0]);
    expect(screen.getByTestId("where").textContent).toBe("/?tab=explorer&period=2026-10&load=m_cac".replace("/?", "/metrics?"));
  });
});
