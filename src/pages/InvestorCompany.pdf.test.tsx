import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorCompany from "@/pages/InvestorCompany";

const toastError = vi.hoisted(() => vi.fn());
const sharedState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const metricsState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: toastError, success: vi.fn() } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/profile/StartupDescriptionSection", () => ({ StartupDescriptionSection: () => null }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({ MetricInfoSheet: () => null }));
vi.mock("@/components/investor/SharedReportView", () => ({ SharedReportView: () => <div>vista del update</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], user_id: "u1" }),
}));
vi.mock("@/hooks/useConnectedCompanyMetrics", () => ({ useConnectedCompanyMetrics: () => metricsState.v }));
vi.mock("@/hooks/useSharedFinancialReports", () => ({ useSharedFinancialReports: () => sharedState.v }));
vi.mock("@/hooks/useSharedDocuments", () => ({ useSharedDocuments: () => ({ documents: [], forbidden: false }) }));
vi.mock("@/hooks/useSharedRoadmap", () => ({ useSharedRoadmap: () => ({ tasks: [], forbidden: false }) }));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => ({ events: [], loading: false }) }));
vi.mock("@/hooks/useReportViewTracking", () => ({ useReportViewTracking: () => {} }));
const rawState = vi.hoisted(() => ({ failure: null as "forbidden" | "error" | null }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {}, loading: false, failure: rawState.failure }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {}, loading: false, error: false }) }));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn(), deleting: false }) }));

const def = (id: string, name: string) => ({ id, name, metric_class: "custom", metric_type: "input", input_key: id, unit: "USD", value_type: "money" });

const shared = (extra: Record<string, unknown> = {}) => ({
  reports: [{ report_id: "r1", name: "Update de octubre", period: "2026-10", published_version: 3, published_at: "2026-10-15T12:00:00Z" }],
  selectedId: "r1",
  setSelectedId: vi.fn(),
  sections: [
    { title: "Ingresos", subtitle: null, blocks: [{ metric_id: "a" }, { metric_id: "oculta" }] },
    { title: "Sección vacía", subtitle: null, blocks: [] },
    { title: "Solo oculta", subtitle: null, blocks: [{ metric_id: "oculta" }] },
  ],
  period: "2026-10",
  name: "Update de octubre",
  version: 3,
  mode: "live",
  publishedAt: "2026-10-15T12:00:00Z",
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

let pdfBodies: Record<string, unknown>[] = [];
let pdfStatus = 200;
const tab = { opener: {} as unknown, location: { href: "" }, close: vi.fn() };

beforeEach(() => {
  pdfBodies = [];
  pdfStatus = 200;
  rawState.failure = null;
  tab.location.href = "";
  tab.close.mockClear();
  toastError.mockClear();
  metricsState.v = { metrics: [def("a", "Ventas")], entries: { a: { "2026-10": 84000, "2026-9": 80000 } }, currencies: {}, loading: false, forbidden: false, updatedAt: null, loadFailed: false };
  sharedState.v = shared();
  vi.stubGlobal("open", vi.fn(() => tab));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/export-report-pdf")) {
        pdfBodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify(pdfStatus === 200 ? { download_url: "https://files.example.com/u.pdf" } : { error: "x" }), { status: pdfStatus });
      }
      return new Response(JSON.stringify({ company_id: "c1", name: "Acme", stage: null }), { status: 200 });
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/companies/c1?tab=updates"]}>
        <Routes>
          <Route path="/companies/:company_id" element={<InvestorCompany />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

const exportAndGetHtml = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Exportar PDF" }));
  await waitFor(() => expect(pdfBodies).toHaveLength(1));
  // La cifra y su unidad van en elementos aparte; el texto que se lee es "USD 84.000" (unidad antes) o "84.000 USD".
  return String(pdfBodies[0].html).replace(/<\/span><span class="unit">/g, " ");
};

describe("InvestorCompany: exportar el update a PDF", () => {
  it("manda report_id y el html armado, y lleva la pestaña al PDF", async () => {
    renderPage();
    const html = await exportAndGetHtml();
    expect(pdfBodies[0].report_id).toBe("r1");
    expect(html).toContain("Update de octubre");
    expect(html).toContain("Ventas");
    expect(html).toContain("$84.000");
    // Con datos actualizados el PDF no es una versión: dice la fecha de los datos y nunca "Versión N" (ADR-0056).
    expect(html).toMatch(/Datos actualizados al \d+ de \w+ de \d{4}/);
    expect(html).not.toContain("Versión 3");
    await waitFor(() => expect(tab.location.href).toBe("https://files.example.com/u.pdf"));
  });

  it("versión fija: el pie dice 'Versión N'", async () => {
    sharedState.v = shared({ mode: "fixed", valuesSnapshot: { "2026-10": { a: { USD: 50000 } } } });
    renderPage();
    const html = await exportAndGetHtml();
    expect(html).toContain("Versión 3");
    expect(html).not.toContain("Datos actualizados al");
  });

  it("el PDF respeta el formato numérico de la startup cuando el servidor lo manda", async () => {
    sharedState.v = shared({ mode: "fixed", numberFormat: "en", valuesSnapshot: { "2026-10": { a: { USD: 1234567.5 } } } });
    renderPage();
    const html = await exportAndGetHtml();
    expect(html).toContain("USD 1,234,568");
  });

  it("métricas calculadas con campos crudos cuyo cálculo falla (403): no se imprime Sin dato, se bloquea y se explica", async () => {
    rawState.failure = "forbidden";
    metricsState.v = {
      ...(metricsState.v as Record<string, unknown>),
      metrics: [
        { id: "a", name: "Ventas", metric_class: "custom", metric_type: "calculated", formula_expression: 'FIELDSUM("importe")', unit: "USD", value_type: "money" },
      ],
    };
    renderPage();
    expect(await screen.findByRole("button", { name: "Exportar PDF" })).toBeDisabled();
    expect(screen.getByText(/No pudimos calcular las métricas que salen de campos de la fuente/)).toBeInTheDocument();
    expect(pdfBodies).toHaveLength(0);
  });

  it("un fallo de campos crudos no bloquea un reporte que no los usa", async () => {
    rawState.failure = "forbidden";
    renderPage();
    expect(await screen.findByRole("button", { name: "Exportar PDF" })).toBeEnabled();
  });

  it("no incluye secciones sin métricas visibles ni nota", async () => {
    renderPage();
    const html = await exportAndGetHtml();
    expect(html).toContain("Ingresos");
    expect(html).not.toContain("Sección vacía");
    expect(html).not.toContain("Solo oculta");
  });

  it("versión fija: hay botón y el PDF sale del snapshot enviado, no de los datos vivos", async () => {
    sharedState.v = shared({ mode: "fixed", valuesSnapshot: { "2026-10": { a: { USD: 50000 }, oculta: { USD: 777 } } } });
    renderPage();
    const html = await exportAndGetHtml();
    expect(html).toContain("USD 50.000");
    expect(html).not.toContain("84.000");
    expect(html).not.toContain("USD 777");
  });

  it("versión fija sin valor en el período: dice Sin dato, nunca cero", async () => {
    sharedState.v = shared({ mode: "fixed", valuesSnapshot: { "2026-10": { a: { USD: null } } } });
    renderPage();
    const html = await exportAndGetHtml();
    expect(html).toContain("Sin dato");
    expect(html).not.toContain("USD 0");
  });

  it("un monto cargado sin moneda no se imprime como USD", async () => {
    metricsState.v = { ...metricsState.v, currencies: { "2026-10": { a: null } } };
    renderPage();
    const html = await exportAndGetHtml();
    expect(html).toContain("84.000 (sin moneda)");
    expect(html).not.toContain("USD 84.000");
  });

  it("sin métricas ni notas el botón se desactiva y lo explica", async () => {
    sharedState.v = shared({ sections: [{ title: "Vacía", subtitle: null, blocks: [] }] });
    renderPage();
    expect(await screen.findByRole("button", { name: "Exportar PDF" })).toBeDisabled();
    expect(screen.getByText("Este update no tiene métricas ni notas para exportar a PDF.")).toBeInTheDocument();
  });

  it("si la lectura de valores falló no exporta un PDF con faltantes falsos", async () => {
    metricsState.v = { ...metricsState.v, loadFailed: true };
    renderPage();
    expect(await screen.findByRole("button", { name: "Exportar PDF" })).toBeDisabled();
    expect(screen.getByText(/No pudimos cargar todos los valores/)).toBeInTheDocument();
  });

  it("doble clic pide un solo PDF", async () => {
    renderPage();
    const button = await screen.findByRole("button", { name: "Exportar PDF" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Generando…" })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Exportar PDF" })).toBeEnabled());
    expect(pdfBodies).toHaveLength(1);
  });

  it.each([
    [500, "No pudimos generar el PDF. Prueba de nuevo en un minuto."],
    [403, "Ya no tienes acceso a este update. Revisa el estado en Conexiones."],
  ])("un %i cierra la pestaña y lo explica", async (status, message) => {
    pdfStatus = status;
    renderPage();
    await exportAndGetHtml();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(message));
    expect(tab.close).toHaveBeenCalled();
  });
});

describe("InvestorCompany: selector de mes sin parpadeo (INV-13)", () => {
  it("con el listado cargado y sin selección resuelta no se pinta el selector de mes", async () => {
    sharedState.v = shared({ selectedId: null, period: null, sections: null, name: null, loadingDetail: false });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Updates" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Seleccionar período" })).not.toBeInTheDocument();
  });

  it("un update legacy sin período ya resuelto sí muestra el selector de mes", async () => {
    sharedState.v = shared({ period: null, reports: [{ report_id: "r1", name: "Legacy", period: null, published_version: 1, published_at: "2026-10-15T12:00:00Z" }] });
    renderPage();
    expect(await screen.findByRole("combobox", { name: "Seleccionar período" })).toBeInTheDocument();
  });
});
