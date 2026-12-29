// INV-21: mes elegible en Métricas de la ficha del fondo, separado del mes del update en la pestaña Updates.
// Usa de verdad useConnectedCompanyMetrics y useMetricReportData (con el cliente HTTP mockeado) para medir el rango pedido.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorCompany from "@/pages/InvestorCompany";

const sharedState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const evalState = vi.hoisted(() => ({ loading: false, error: false, retry: vi.fn() }));
const rawOverride = vi.hoisted(() => ({ v: null as null | ((args: unknown[]) => Record<string, unknown>) }));
const rawCalls = vi.hoisted(() => ({ v: [] as { periods: string[] }[] }));
const sectionProps = vi.hoisted(() => ({ v: [] as Record<string, unknown>[] }));
const livePdfCalls = vi.hoisted(() => ({ v: [] as Record<string, unknown>[] }));

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/profile/StartupDescriptionSection", () => ({ StartupDescriptionSection: () => null }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({ MetricInfoSheet: () => null }));
vi.mock("@/components/investor/StartupProfileOverview", () => ({
  StartupProfileOverview: ({ lastDataPeriod }: { lastDataPeriod: string | null }) => <div data-testid="last-data">{lastDataPeriod ?? "ninguno"}</div>,
}));
vi.mock("@/components/investor/SharedReportView", () => ({
  SharedReportView: ({ renderLive }: { renderLive: () => React.ReactNode }) => <div>{renderLive()}</div>,
}));
vi.mock("@/components/metrics/ReportSectionView", () => ({
  ReportSectionView: (props: Record<string, unknown>) => {
    sectionProps.v.push(props);
    const p = props.period as { month: number; year: number };
    return <div data-testid="section" data-period={`${p.year}-${p.month}`} data-raw={JSON.stringify(props.rawFieldValues)} />;
  },
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], user_id: "u1" }),
}));
vi.mock("@/hooks/useSharedFinancialReports", () => ({ useSharedFinancialReports: () => sharedState.v }));
vi.mock("@/hooks/useSharedDocuments", () => ({ useSharedDocuments: () => ({ documents: [], forbidden: false }) }));
vi.mock("@/hooks/useSharedRoadmap", () => ({ useSharedRoadmap: () => ({ tasks: [], forbidden: false }) }));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => ({ events: [], loading: false }) }));
vi.mock("@/hooks/useReportViewTracking", () => ({ useReportViewTracking: () => {} }));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn(), deleting: false }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: (_c: string | null, ids: string[], spec: { period_to: string } | null) => ({
    values: spec ? Object.fromEntries(ids.map((id) => [id, { [spec.period_to]: 7 }])) : {},
    loading: evalState.loading,
    error: evalState.error,
    retry: evalState.retry,
  }),
}));
vi.mock("@/hooks/useRawFieldValues", async (orig) => {
  const real = await orig<typeof import("@/hooks/useRawFieldValues")>();
  return {
    useRawFieldValues: (...args: Parameters<typeof real.useRawFieldValues>) => {
      rawCalls.v.push({ periods: args[1] });
      // Siempre se llama al hook real (mismo orden de hooks); el override solo reemplaza lo que devuelve.
      const actual = real.useRawFieldValues(...args);
      return rawOverride.v ? rawOverride.v(args as unknown[]) : actual;
    },
  };
});
vi.mock("@/lib/reportPdfSections", async (orig) => {
  const real = await orig<typeof import("@/lib/reportPdfSections")>();
  return {
    ...real,
    buildLivePdfSections: (input: Parameters<typeof real.buildLivePdfSections>[0]) => {
      livePdfCalls.v.push(input as unknown as Record<string, unknown>);
      return real.buildLivePdfSections(input);
    },
  };
});

const def = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  metric_id: id, name, category: "growth", metric_type: "input", input_key: id, formula_expression: null, unit: null, display_order: 0, active: true, metric_class: "custom", ...extra,
});
const A = def("a", "Ventas");
const Q = def("q", "Clientes", { metric_type: "calculated", input_key: null, query: { type: "aggregation", aggregation: "count", filters: [] } });
const F = def("f", "Importe", { metric_type: "calculated", input_key: null, formula_expression: 'FIELDSUM("importe")' });

const rec = (period: string, a: number) => ({ period, a });
// Períodos del servidor: AAAA-M sin cero.
const SERIES = [rec("2026-8", 111), rec("2026-9", 222), rec("2026-10", 333), rec("2026-11", 444)];

let fetchMock: ReturnType<typeof vi.fn>;
let defs: Record<string, unknown>[] = [];
let records: Record<string, unknown>[] = [];
let shareMode: string | undefined;
let rawStatuses: number[] = [];

function installFetch() {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("list-metrics")) return new Response(JSON.stringify({ metrics: defs, share_mode: shareMode }), { status: 200 });
    if (u.includes("list-records")) return new Response(JSON.stringify({ records, share_mode: shareMode }), { status: 200 });
    if (u.includes("query-raw-fields")) {
      const status = rawStatuses.shift() ?? 200;
      const body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify(status === 200 ? { results: body.queries.map(() => ({ value: 5 })) } : { error: "x" }), { status });
    }
    if (u.endsWith("/export-report-pdf")) return new Response(JSON.stringify({ download_url: "https://files.example.com/u.pdf" }), { status: 200 });
    if (u.includes("get-company-profile")) return new Response(JSON.stringify({ company_id: "c1", name: "Acme", stage: null }), { status: 200 });
    return new Response("{}", { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
}
const recordsCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("list-records")).map(([u]) => String(u));

const report = (period: string | null = "2026-10", extra: Record<string, unknown> = {}) => ({
  reports: [{ report_id: "r1", name: "Update de octubre", period, published_version: 1, published_at: "2026-11-02T12:00:00Z" }],
  selectedId: "r1",
  setSelectedId: vi.fn(),
  sections: [{ title: "Ingresos", subtitle: null, blocks: [{ metric_id: "a" }, { metric_id: "q" }] }],
  period,
  name: "Update de octubre",
  version: 1,
  mode: "live",
  publishedAt: "2026-11-02T12:00:00Z",
  dataUpdatedAt: null,
  valuesSnapshot: null,
  unavailable: false,
  snapshotMissing: false,
  numberFormat: null,
  timezone: null,
  loadingReports: false,
  loadingDetail: false,
  forbidden: false,
  isError: false,
  errorStatus: undefined,
  retry: vi.fn(),
  ...extra,
});

beforeEach(() => {
  // Solo se simula Date: react-query y waitFor siguen con sus temporizadores reales. Hoy es el 3 de diciembre de 2026.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
  defs = [A];
  records = SERIES;
  shareMode = undefined;
  rawStatuses = [];
  evalState.loading = false;
  evalState.error = false;
  evalState.retry = vi.fn();
  rawOverride.v = null;
  rawCalls.v = [];
  sectionProps.v = [];
  livePdfCalls.v = [];
  sharedState.v = { ...report(), reports: [], selectedId: null, sections: undefined, period: null };
  installFetch();
  vi.stubGlobal("open", vi.fn(() => ({ opener: {}, location: { href: "" }, close: vi.fn() })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Probe() {
  const loc = useLocation();
  const type = useNavigationType();
  return (
    <>
      <span data-testid="url">{loc.search}</span>
      <span data-testid="nav">{type}</span>
    </>
  );
}
function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>atrás</button>;
}

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Probe />
        <Back />
        <Routes>
          <Route path="/companies/:company_id" element={<InvestorCompany />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

const url = () => screen.getByTestId("url").textContent;
const combo = () => screen.getByRole("combobox", { name: "Seleccionar período" });
function choose(name: string | RegExp) {
  fireEvent.keyDown(combo(), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name }));
}
const optionNames = () => {
  fireEvent.keyDown(combo(), { key: "Enter" });
  const names = screen.getAllByRole("option").map((o) => o.textContent ?? "");
  fireEvent.keyDown(screen.getAllByRole("option")[0], { key: "Escape" });
  return names;
};
const openMetrics = async (qs = "") => {
  renderAt(`/companies/c1?tab=metrics${qs}`);
  await screen.findByText("Ventas");
};
const clickTab = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("INV-21: selector de mes en Métricas", () => {
  it("1 muestra el selector con la etiqueta visible Mes asociada al control", async () => {
    await openMetrics();
    expect(screen.getByLabelText("Mes")).toBe(combo());
    expect(screen.getByText("Mes")).toBeVisible();
  });

  it("2 elegir septiembre pone ?month=2026-09 con replace y las tarjetas muestran septiembre", async () => {
    await openMetrics();
    expect(screen.getByText(/444/)).toBeInTheDocument();
    choose("Sep 2026");
    await waitFor(() => expect(url()).toContain("month=2026-09"));
    expect(url()).toContain("tab=metrics");
    expect(screen.getByTestId("nav").textContent).toBe("REPLACE");
    expect(screen.getByText(/Valores de septiembre 2026 y su cambio frente al mes anterior\./)).toBeInTheDocument();
    expect(screen.getByText(/222/)).toBeInTheDocument();
    expect(screen.queryByText(/444/)).not.toBeInTheDocument();
  });

  it("3 ?tab=metrics&month=2026-09 abre en septiembre", async () => {
    await openMetrics("&month=2026-09");
    expect(screen.getByText(/Valores de septiembre 2026/)).toBeInTheDocument();
    expect(screen.getByText(/222/)).toBeInTheDocument();
    expect(screen.queryByText(/Te mostramos/)).not.toBeInTheDocument();
  });

  it("4 el rango de datos es fijo de 60 meses: se pide una sola vez aunque se cambie tres veces de mes", async () => {
    await openMetrics();
    choose("Sep 2026");
    await waitFor(() => expect(url()).toContain("month=2026-09"));
    choose("Oct 2026");
    await waitFor(() => expect(url()).toContain("month=2026-10"));
    choose("Ago 2026");
    await waitFor(() => expect(url()).toContain("month=2026-08"));
    const calls = recordsCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("from=2021-12");
    expect(calls[0]).toContain("to=2026-12");
  });

  it("5 con septiembre elegido, lastDataPeriod del Resumen sigue siendo el último mes con dato", async () => {
    await openMetrics("&month=2026-09");
    clickTab("Resumen");
    expect((await screen.findByTestId("last-data")).textContent).toBe("2026-11");
  });

  it("6 cambiar de mes no muestra el LoadingState de pantalla", async () => {
    await openMetrics();
    choose("Sep 2026");
    expect(screen.queryByLabelText("Cargando…")).not.toBeInTheDocument();
    expect(screen.queryByText("Cargando…")).not.toBeInTheDocument();
    expect(screen.getByText("Ventas")).toBeInTheDocument();
    expect(combo()).toBeInTheDocument();
  });
});

describe("INV-21: carga y errores", () => {
  it("7 mientras una métrica calculada espera su valor la tarjeta está en carga y no dice Sin dato", async () => {
    defs = [A, Q, F];
    evalState.loading = true;
    rawOverride.v = () => ({ valuesByPeriod: {}, loading: true, failure: null });
    await openMetrics();
    expect(document.querySelectorAll('[aria-busy="true"]').length).toBeGreaterThanOrEqual(2);
    // La métrica manual sí tiene su valor.
    expect(screen.getByText(/444/)).toBeInTheDocument();
    // Ninguna de las dos en carga dice "Sin dato".
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
  });

  it("8a un fallo de evaluate-metrics muestra el error con Reintentar, que vuelve a pedir", async () => {
    defs = [A, Q];
    evalState.error = true;
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("No pudimos cargar las métricas.")).toBeInTheDocument();
    expect(screen.queryByText("Ventas")).not.toBeInTheDocument();
    evalState.error = false;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(evalState.retry).toHaveBeenCalledTimes(1);
    await screen.findByText("Ventas");
    expect(recordsCalls()).toHaveLength(2);
  });

  it("8b si las series no cargaron (loadFailed) muestra el error, no un vacío", async () => {
    fetchMock.mockImplementation(async (u: string) => {
      if (String(u).includes("list-records")) return new Response("{}", { status: 500 });
      if (String(u).includes("list-metrics")) return new Response(JSON.stringify({ metrics: defs }), { status: 200 });
      return new Response(JSON.stringify({ company_id: "c1", name: "Acme", stage: null }), { status: 200 });
    });
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("No pudimos cargar las métricas.")).toBeInTheDocument();
    expect(screen.queryByText(/no está compartiendo métricas/)).not.toBeInTheDocument();
  });

  it("8c un fallo de campos de la fuente con una métrica que los usa: error, y Reintentar hace un pedido nuevo a query-raw-fields", async () => {
    defs = [A, F];
    rawStatuses = [500, 200];
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("No pudimos cargar las métricas.")).toBeInTheDocument();
    const rawCalls1 = fetchMock.mock.calls.filter(([u]) => String(u).includes("query-raw-fields")).length;
    expect(rawCalls1).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("query-raw-fields")).length).toBe(2));
    expect(await screen.findByText("Importe")).toBeInTheDocument();
    expect(screen.queryByText("No pudimos cargar las métricas.")).not.toBeInTheDocument();
  });

  it("8d un fallo de campos de la fuente sin ninguna métrica que los use en la grilla no rompe la pestaña", async () => {
    defs = [A];
    rawOverride.v = () => ({ valuesByPeriod: {}, loading: false, failure: "error" });
    await openMetrics();
    expect(screen.queryByText("No pudimos cargar las métricas.")).not.toBeInTheDocument();
    expect(screen.getByText(/444/)).toBeInTheDocument();
  });
});

describe("INV-21: mes por defecto de Métricas", () => {
  it("9a datos hasta noviembre y hoy 3 de diciembre: abre en noviembre", async () => {
    await openMetrics();
    expect(screen.getByText(/Valores de noviembre 2026/)).toBeInTheDocument();
  });

  it("9b con datos parciales de diciembre abre en diciembre, rotulado en curso", async () => {
    records = [...SERIES, rec("2026-12", 555)];
    await openMetrics();
    expect(screen.getByText(/Valores de diciembre 2026/)).toBeInTheDocument();
    expect(screen.getByText(/555/)).toBeInTheDocument();
    expect(optionNames()[0]).toBe("Dic 2026 (en curso)");
  });

  it("9c sin ningún dato abre en el último mes cerrado", async () => {
    records = [];
    await openMetrics();
    expect(screen.getByText(/Valores de noviembre 2026/)).toBeInTheDocument();
  });

  it("9d un dato en un mes futuro se descarta y cae en el último mes cerrado", async () => {
    records = [rec("2027-3", 1)];
    await openMetrics();
    expect(screen.getByText(/Valores de noviembre 2026/)).toBeInTheDocument();
  });

  it("10 el update de noviembre con métricas solo hasta septiembre: Métricas abre en septiembre", async () => {
    records = [rec("2026-8", 111), rec("2026-9", 222)];
    sharedState.v = report("2026-11");
    await openMetrics();
    expect(screen.getByText(/Valores de septiembre 2026/)).toBeInTheDocument();
  });

  it("10b mientras cargan las series no hay mes provisional: solo el estado de carga", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (u: string, i?: RequestInit) => {
      if (String(u).includes("list-records")) await gate;
      return base(u, i);
    });
    renderAt("/companies/c1?tab=metrics");
    await screen.findByRole("button", { name: "Métricas" });
    expect(screen.queryByText(/Valores de/)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    await act(async () => release());
    expect(await screen.findByText(/Valores de noviembre 2026/)).toBeInTheDocument();
  });
});

describe("INV-21: el mes del update no se mezcla con el de Métricas (regresión)", () => {
  beforeEach(() => {
    defs = [A, Q];
    sharedState.v = report("2026-10");
  });

  it("11 con un update vivo de octubre, cambiar a septiembre en Métricas y volver a Updates lo deja en octubre", async () => {
    renderAt("/companies/c1?tab=updates");
    await waitFor(() => expect(screen.getByTestId("section").dataset.period).toBe("2026-10"));
    clickTab("Métricas");
    await screen.findByText("Ventas");
    choose("Sep 2026");
    await waitFor(() => expect(url()).toContain("month=2026-09"));
    clickTab("Updates");
    await waitFor(() => expect(screen.getByTestId("section").dataset.period).toBe("2026-10"));
    expect(screen.getByText("Período: Oct 2026")).toBeInTheDocument();
    // Los valores de campos de la fuente que recibe el update son los de octubre.
    const last = sectionProps.v[sectionProps.v.length - 1];
    expect(last.period).toEqual({ month: 10, year: 2026 });
    // El PDF también sale de octubre.
    await waitFor(() => expect(screen.getByRole("button", { name: "Exportar PDF" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(livePdfCalls.v.length).toBeGreaterThan(0));
    const call = livePdfCalls.v[livePdfCalls.v.length - 1];
    expect(call.period).toEqual({ month: 10, year: 2026 });
    expect(call.evaluatedValues).toEqual({ q: { "2026-10": 7 } });
  });

  it("11b el update de octubre recibe los valores de campos de la fuente de octubre y no los de septiembre", async () => {
    defs = [A, F];
    sharedState.v = report("2026-10", { sections: [{ title: "x", subtitle: null, blocks: [{ metric_id: "f" }] }] });
    rawOverride.v = (args) => {
      const periods = args[1] as string[];
      return { valuesByPeriod: Object.fromEntries(periods.map((p) => [p, { k: Number(p.slice(5)) }])), loading: false, failure: null };
    };
    renderAt("/companies/c1?tab=metrics&month=2026-09");
    await screen.findByText("Ventas");
    clickTab("Updates");
    const section = await screen.findByTestId("section");
    expect(JSON.parse(section.dataset.raw!)).toEqual({ k: 10 });
  });

  it("12 ir y volver entre pestañas conserva ?month=", async () => {
    await openMetrics("&month=2026-09");
    clickTab("Updates");
    await waitFor(() => expect(url()).toContain("tab=updates"));
    expect(url()).toContain("month=2026-09");
    clickTab("Métricas");
    await waitFor(() => expect(url()).toContain("tab=metrics"));
    expect(url()).toContain("month=2026-09");
    expect(screen.getByText(/Valores de septiembre 2026/)).toBeInTheDocument();
  });

  it("13 el enlace de Updates lleva a Métricas de ese mes con push, Atrás vuelve y no aparece sin período", async () => {
    renderAt("/companies/c1?tab=updates&report=r1");
    const link = await screen.findByRole("button", { name: "Ver todas las métricas de octubre 2026" });
    fireEvent.click(link);
    await waitFor(() => expect(url()).toContain("tab=metrics"));
    expect(url()).toContain("month=2026-10");
    expect(url()).not.toContain("report=");
    expect(screen.getByTestId("nav").textContent).toBe("PUSH");
    expect(await screen.findByText(/Valores de octubre 2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("atrás"));
    await waitFor(() => expect(url()).toContain("tab=updates"));
    expect(screen.getByText("Período: Oct 2026")).toBeInTheDocument();
  });

  it("13b un update con period 2026-9 lleva a month=2026-09 sin aviso", async () => {
    sharedState.v = report("2026-9");
    renderAt("/companies/c1?tab=updates");
    fireEvent.click(await screen.findByRole("button", { name: "Ver todas las métricas de septiembre 2026" }));
    await waitFor(() => expect(url()).toContain("month=2026-09"));
    await screen.findByText(/Valores de septiembre 2026/);
    expect(screen.queryByText(/Te mostramos/)).not.toBeInTheDocument();
  });

  it("13c sin período del update (reporte legacy) no se muestra el enlace", async () => {
    sharedState.v = report(null);
    renderAt("/companies/c1?tab=updates");
    await screen.findByText(/Los updates que Acme te envió/);
    expect(screen.queryByRole("button", { name: /Ver todas las métricas/ })).not.toBeInTheDocument();
  });
});

describe("INV-21: opciones del selector", () => {
  it("14 con options lista solo esas opciones; sin options, exactamente los 12 meses de hoy", async () => {
    const { PeriodSelect } = await import("@/components/metrics/PeriodSelect");
    const noop = () => {};
    const { unmount } = render(<PeriodSelect period={{ month: 9, year: 2026 }} onChange={noop} options={["2026-10", "2026-9"]} />);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Oct 2026", "Sep 2026"]);
    unmount();
    render(<PeriodSelect period={{ month: 12, year: 2026 }} onChange={noop} />);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    const names = screen.getAllByRole("option").map((o) => o.textContent);
    expect(names).toEqual(["Dic 2026", "Nov 2026", "Oct 2026", "Sep 2026", "Ago 2026", "Jul 2026", "Jun 2026", "May 2026", "Abr 2026", "Mar 2026", "Feb 2026", "Ene 2026"]);
  });

  it("15a reporte fijo: sin meses posteriores al último con dato", async () => {
    shareMode = "fixed";
    await openMetrics();
    expect(optionNames()).toEqual(["Nov 2026", "Oct 2026", "Sep 2026", "Ago 2026"]);
  });

  it("15b reporte vivo: hasta el mes actual, rotulado en curso, y desde el primer mes con dato", async () => {
    shareMode = "live";
    await openMetrics();
    expect(optionNames()).toEqual(["Dic 2026 (en curso)", "Nov 2026", "Oct 2026", "Sep 2026", "Ago 2026"]);
  });

  it("15c sin métricas no hay selector", async () => {
    defs = [];
    renderAt("/companies/c1?tab=metrics");
    await screen.findByText("Acme no está compartiendo métricas con tu fondo.");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText("Mes")).not.toBeInTheDocument();
  });

  it("15d con métricas pero sin datos ni updates cae a los 12 meses de siempre", async () => {
    records = [];
    await openMetrics();
    expect(optionNames()).toHaveLength(12);
  });

  it("15e las opciones son meses contiguos aunque falte un mes intermedio", async () => {
    records = [rec("2026-6", 1), rec("2026-10", 2)];
    await openMetrics();
    expect(optionNames()).toEqual(["Dic 2026 (en curso)", "Nov 2026", "Oct 2026", "Sep 2026", "Ago 2026", "Jul 2026", "Jun 2026"]);
  });

  it("15f nunca ofrece más de 36 meses", async () => {
    records = [rec("2019-1", 1), rec("2026-10", 2)];
    await openMetrics();
    expect(optionNames()).toHaveLength(36);
  });
});

describe("INV-21: ?month= que no se puede usar", () => {
  it("16a un mes futuro: aviso exacto, mes por defecto y la URL no se reescribe", async () => {
    await openMetrics("&month=2027-02");
    expect(screen.getByText("El mes de febrero 2027 todavía no empezó. Te mostramos noviembre 2026.")).toBeInTheDocument();
    expect(screen.getByText(/Valores de noviembre 2026/)).toBeInTheDocument();
    expect(url()).toContain("month=2027-02");
  });

  it("16b un mes de hace más de 36 meses: aviso del tope de 36 meses, no de falta de datos", async () => {
    await openMetrics("&month=2023-11");
    expect(screen.getByText("Puedes ver hasta 36 meses atrás. Te mostramos noviembre 2026.")).toBeInTheDocument();
    expect(url()).toContain("month=2023-11");
  });

  it("16c un valor ilegible: aviso exacto", async () => {
    await openMetrics("&month=hola");
    expect(screen.getByText("Ese mes no es válido. Te mostramos noviembre 2026.")).toBeInTheDocument();
    expect(url()).toContain("month=hola");
  });

  it("17 un mes dentro de 36 meses fuera de las opciones se acepta y aparece como opción", async () => {
    await openMetrics("&month=2025-03");
    expect(screen.queryByText(/Te mostramos/)).not.toBeInTheDocument();
    expect(screen.getByText(/Valores de marzo 2025/)).toBeInTheDocument();
    expect(optionNames()).toContain("Mar 2025");
  });

  it("18 la URL lleva AAAA-MM con cero aunque el selector use AAAA-M: septiembre y octubre", async () => {
    await openMetrics();
    choose("Sep 2026");
    await waitFor(() => expect(url()).toContain("month=2026-09"));
    choose("Oct 2026");
    await waitFor(() => expect(url()).toContain("month=2026-10"));
    expect(url()).not.toContain("month=2026-9&");
  });
});

describe("INV-21: sin acceso, sin compartir y textos", () => {
  it("19 sin acceso no hay selector ni línea de vacío", async () => {
    fetchMock.mockImplementation(async (u: string) => {
      if (String(u).includes("get-company-profile")) return new Response(JSON.stringify({ company_id: "c1", name: "Acme", stage: null }), { status: 200 });
      return new Response("{}", { status: 403 });
    });
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("No tienes acceso a esta información.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Valores de/)).not.toBeInTheDocument();
    expect(screen.queryByText(/no está compartiendo métricas/)).not.toBeInTheDocument();
  });

  it("20 una startup que dejó de compartir: título con su nombre y la descripción de siempre", async () => {
    defs = [];
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("Acme no está compartiendo métricas con tu fondo.")).toBeInTheDocument();
    expect(screen.getByText(/Aparecen cuando la startup las comparte con tu fondo\./)).toBeInTheDocument();
    expect(screen.queryByText(/todavía no publicó/)).not.toBeInTheDocument();
  });

  it("21a Métricas: la fila Mes, el párrafo con el mes y su cambio, y la línea de ayuda", async () => {
    await openMetrics();
    expect(screen.getByText("Mes")).toBeInTheDocument();
    expect(screen.getByText(/^Valores de noviembre 2026 y su cambio frente al mes anterior\./)).toBeInTheDocument();
    expect(screen.getByText("Toca una métrica para ver qué es, cómo se calcula y su evolución.")).toBeInTheDocument();
  });

  it("21b Updates: subtítulo sin la palabra reporte; en vivo no dice 'tal como los envió'", async () => {
    sharedState.v = report("2026-10");
    renderAt("/companies/c1?tab=updates");
    const p = await screen.findByText(/Los updates que Acme te envió\./);
    expect(p.textContent).toContain("Cada uno es lo que quiso contarte de un mes.");
    expect(p.textContent).not.toMatch(/reporte/i);
    expect(p.textContent).not.toContain("tal como");
  });

  it("21c Updates en versión fija agrega 'Se ven tal como los envió.'", async () => {
    sharedState.v = report("2026-10", { mode: "fixed" });
    renderAt("/companies/c1?tab=updates");
    const p = await screen.findByText(/Los updates que Acme te envió\./);
    expect(p.textContent).toContain("Se ven tal como los envió.");
  });
});

describe("INV-21: integridad del rango de datos", () => {
  it("22 el rango pedido llega 24 meses antes del mes elegible más viejo (SUMLAST, AVGLAST y YTD no calculan con menos meses)", async () => {
    await openMetrics("&month=2024-01");
    const [call] = recordsCalls();
    const from = /from=(\d{4})-(\d{2})/.exec(call)!;
    const fromIndex = Number(from[1]) * 12 + Number(from[2]);
    const oldestSelectable = 2024 * 12 + 1;
    expect(oldestSelectable - fromIndex).toBeGreaterThanOrEqual(24);
    expect(call).toContain("to=2026-12");
  });

  it("22b un update más viejo que lo que cubre el rango fijo extiende el rango hasta 24 meses antes de ese update", async () => {
    sharedState.v = report("2021-5");
    await openMetrics();
    const [call] = recordsCalls();
    const from = /from=(\d{4})-(\d{2})/.exec(call)!;
    expect(2021 * 12 + 5 - (Number(from[1]) * 12 + Number(from[2]))).toBeGreaterThanOrEqual(24);
  });

  it("los períodos de campos de la fuente son la unión de los dos meses, sin repetidos y ordenados", async () => {
    defs = [A, F];
    sharedState.v = report("2026-10", { sections: [{ title: "x", subtitle: null, blocks: [{ metric_id: "f" }] }] });
    await openMetrics("&month=2026-09");
    const periods = rawCalls.v[rawCalls.v.length - 1].periods;
    expect(new Set(periods).size).toBe(periods.length);
    expect(periods).toEqual([...periods].sort());
    expect(periods).toEqual(expect.arrayContaining(["2026-09", "2026-08", "2026-10"]));
  });
});

// within se usa para acotar búsquedas cuando el DOM crezca.
void within;
