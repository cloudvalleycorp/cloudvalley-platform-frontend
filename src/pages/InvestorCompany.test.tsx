import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { RouteTitle } from "@/components/RouteTitle";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorCompany from "@/pages/InvestorCompany";
import { latestUpdate, readShareInfo } from "@/hooks/useConnectedCompanyMetrics";

const toastInfo = vi.hoisted(() => vi.fn());
const metricsState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const roadmapState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("sonner", () => ({ toast: { info: toastInfo, error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/profile/StartupDescriptionSection", () => ({ StartupDescriptionSection: () => null }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({ MetricInfoSheet: () => null }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], user_id: "u1" }),
}));
vi.mock("@/hooks/useConnectedCompanyMetrics", async (orig) => ({
  ...(await orig<typeof import("@/hooks/useConnectedCompanyMetrics")>()),
  useConnectedCompanyMetrics: () => metricsState.v,
}));
vi.mock("@/hooks/useSharedFinancialReports", () => ({ useSharedFinancialReports: () => ({ reports: [], selectedId: null, setSelectedId: vi.fn(), forbidden: false }) }));
vi.mock("@/hooks/useSharedDocuments", () => ({ useSharedDocuments: () => ({ documents: [], forbidden: false }) }));
vi.mock("@/hooks/useSharedRoadmap", () => ({ useSharedRoadmap: () => roadmapState.v }));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
const activityState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => activityState.v }));
vi.mock("@/hooks/useRoadmapPillars", () => ({ useRoadmapPillars: () => ({ pillars: [], isError: false, retry: vi.fn() }) }));
vi.mock("@/hooks/useReportViewTracking", () => ({ useReportViewTracking: () => {} }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {} }) }));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn(), deleting: false }) }));
vi.mock("@/hooks/useMetricReportData", () => ({
  useMetricReportData: () => ({ inputsForPeriod: () => ({}), currentInputs: {}, prevInputs: {}, prev: { m: 1, y: 2026 }, historyInputs: {}, formulaHistory: {}, baseRawFieldPeriods: [] }),
}));

const def = (id: string, name: string, cls: string) => ({ id, name, metric_class: cls, metric_type: "input", input_key: id, unit: null });

beforeEach(() => {
  toastInfo.mockClear();
  activityState.v = { events: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  roadmapState.v = { tasks: [], forbidden: false, readinessScore: 64, readinessApplicable: true };
  metricsState.v = { metrics: [def("a", "Ventas", "standard")], entries: {}, loading: false, forbidden: false, updatedAt: "2026-10-20T12:00:00+00:00" };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ company_id: "c1", name: "Acme", stage: null }) })));
});

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/companies/:company_id" element={<InvestorCompany />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("InvestorCompany: pestaña Métricas unificada (D68)", () => {
  it("hay una sola pestaña Métricas y no Performance ni KPIs", async () => {
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByRole("button", { name: "Métricas" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Performance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "KPIs" })).not.toBeInTheDocument();
    expect(await screen.findByText("Ventas")).toBeInTheDocument();
    expect(screen.getByText(/Actualizado el 20 de octubre de 2026/)).toBeInTheDocument();
  });

  it.each(["performance", "kpis"])("?tab=%s antiguo cae en Métricas con aviso", async (old) => {
    renderAt(`/companies/c1?tab=${old}`);
    expect(await screen.findByText("Ventas")).toBeInTheDocument();
    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith(expect.stringContaining("pestaña Métricas")));
  });

  it("sin fecha del servidor no muestra 'Actualizado el'", async () => {
    metricsState.v = { ...metricsState.v, updatedAt: null };
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("Ventas")).toBeInTheDocument();
    expect(screen.queryByText(/Actualizado el/)).not.toBeInTheDocument();
  });
});

describe("InvestorCompany: fila de pestañas (INV-51)", () => {
  it("no muestra el control vertical con flechitas: la fila solo se desplaza en horizontal", async () => {
    renderAt("/companies/c1");
    const fila = (await screen.findByRole("button", { name: "Resumen" })).parentElement!;
    expect(fila).toHaveClass("overflow-x-auto");
    expect(fila).toHaveClass("overflow-y-hidden");
  });
});

describe("InvestorCompany: versión enviada (D79)", () => {
  it("con share_mode fixed muestra solo la versión enviada (D-09)", async () => {
    metricsState.v = { ...metricsState.v, shareMode: "fixed", sentAt: "2026-10-15T12:00:00+00:00" };
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("Ventas")).toBeInTheDocument();
    expect(screen.getByText(/Versión enviada el 15 de octubre de 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/Actualizado el/)).not.toBeInTheDocument();
  });

  it("con share_mode mixed muestra la versión enviada y la actualización", async () => {
    metricsState.v = { ...metricsState.v, shareMode: "mixed", sentAt: "2026-10-15T12:00:00+00:00" };
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("Ventas")).toBeInTheDocument();
    expect(screen.getByText(/Versión enviada el 15 de octubre de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Actualizado el 20 de octubre de 2026/)).toBeInTheDocument();
  });

  it("en live no cambia nada, aunque llegue sent_at", async () => {
    metricsState.v = { ...metricsState.v, shareMode: "live", sentAt: "2026-10-15T12:00:00+00:00" };
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("Ventas")).toBeInTheDocument();
    expect(screen.queryByText(/Versión enviada/)).not.toBeInTheDocument();
    expect(screen.getByText(/Actualizado el 20 de octubre de 2026/)).toBeInTheDocument();
  });

  it("fixed sin sent_at no inventa la fecha", async () => {
    metricsState.v = { ...metricsState.v, shareMode: "fixed", sentAt: null };
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("Ventas")).toBeInTheDocument();
    expect(screen.queryByText(/Versión enviada/)).not.toBeInTheDocument();
  });
});

describe("InvestorCompany: el fondo no ve Readiness (D85a, D96)", () => {
  const task = { startup_task_id: "c1_t1", task_id: "t1", status: "pending", title: "Cap table", criticality: "recommended", is_overdue: false, due_date: null, created_at: null, scope: "fund" };
  it("Tasks lista las tareas sin mostrar el puntaje, aunque readiness sea aplicable", async () => {
    roadmapState.v = { ...roadmapState.v, tasks: [task] };
    renderAt("/companies/c1?tab=tasks");
    expect(await screen.findByText("Cap table")).toBeInTheDocument();
    expect(screen.queryByText(/Readiness/)).not.toBeInTheDocument();
  });
});

describe("readShareInfo", () => {
  it("toma la primera fuente con share_mode válido y descarta valores raros", () => {
    expect(readShareInfo({ share_mode: "fixed", sent_at: "2026-10-15T00:00:00Z" }, { share_mode: "live" })).toEqual({
      shareMode: "fixed",
      sentAt: "2026-10-15T00:00:00Z",
    });
    expect(readShareInfo(null, { share_mode: "mixed", sent_at: null })).toEqual({ shareMode: "mixed", sentAt: null });
    expect(readShareInfo({ share_mode: "otro" }, undefined)).toEqual({ shareMode: null, sentAt: null });
  });
});

describe("latestUpdate", () => {
  it("prefiere data_updated_at y si no, el updated_at más reciente", () => {
    expect(latestUpdate("2026-10-01T00:00:00Z", [{ updated_at: "2026-11-01T00:00:00Z" }])).toBe("2026-10-01T00:00:00Z");
    expect(latestUpdate(undefined, [{ updated_at: "2026-10-01T00:00:00Z" }, { updated_at: "2026-11-01T00:00:00Z" }, {}])).toBe("2026-11-01T00:00:00Z");
    expect(latestUpdate(undefined, [{ period: "2026-10" }])).toBeNull();
  });
});

describe("InvestorCompany: ficha (F.1, D96)", () => {
  it("el Overview usa website_url, vertical y LinkedIn que devuelve get-company-profile", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({
      company_id: "c1", name: "Acme", stage: "seed", industry: "Fintech", business_model: "saas_b2b", website: null,
      website_url: "https://acme.com", vertical: "Pagos B2B", linkedin_url: "https://linkedin.com/company/acme", readiness_score: 64,
    }) })));
    renderAt("/companies/c1");
    expect(await screen.findByText("Pagos B2B")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /acme\.com/ })).toHaveAttribute("href", "https://acme.com");
    expect(screen.getByRole("link", { name: /LinkedIn/ })).toBeInTheDocument();
    expect(screen.queryByText(/Readiness/)).not.toBeInTheDocument();
  });

  it("la cabecera muestra el modelo de negocio con la etiqueta del catálogo y no el valor crudo (FND-36)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({
      company_id: "c1", name: "Acme", stage: "seed", industry: "Fintech", business_model: "saas", readiness_score: 64,
    }) })));
    renderAt("/companies/c1");
    expect((await screen.findAllByText("SaaS")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Saas")).not.toBeInTheDocument();
    expect(screen.queryByText("saas")).not.toBeInTheDocument();
  });

  it("un modelo de negocio fuera del catálogo se ve sin guiones bajos en la cabecera (FND-36)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({
      company_id: "c1", name: "Acme", stage: "seed", industry: "Fintech", business_model: "modelo_propio_x", readiness_score: 64,
    }) })));
    renderAt("/companies/c1");
    expect((await screen.findAllByText("modelo propio x")).length).toBeGreaterThan(0);
    expect(screen.queryByText("modelo propio_x")).not.toBeInTheDocument();
  });

  it("sin conexión viva (403) explica el motivo y a dónde ir", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) })));
    renderAt("/companies/c1");
    expect(await screen.findByText(/Tu fondo no tiene una conexión activa con esta startup/)).toBeInTheDocument();
    expect(screen.getByText(/revisa el estado en Conexiones/)).toBeInTheDocument();
  });
});

describe("InvestorCompany: Activity ante un fallo de carga", () => {
  it("un fallo de actividad muestra el aviso con Reintentar y no dice que no hay actividad", async () => {
    activityState.v = { ...activityState.v, isError: true, errorStatus: 500 };
    renderAt("/companies/c1?tab=activity");
    expect(await screen.findByText(/No pudimos cargar la actividad/)).toBeInTheDocument();
    expect(screen.queryByText("Todavía no hay actividad para mostrar.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(activityState.v.retry).toHaveBeenCalledTimes(1);
  });
});

describe("InvestorCompany: título de la pestaña del navegador (INV-57)", () => {
  function GoTo({ to, children }: { to: string; children: string }) {
    const navigate = useNavigate();
    return <button onClick={() => navigate(to)}>{children}</button>;
  }
  it("RouteTitle y la ficha juntos: el título lleva el nombre y cambia al pasar de una startup a otra", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/companies/c1"]}>
          <RouteTitle />
          <GoTo to="/companies/c2">ir a Beta</GoTo>
          <GoTo to="/companies/c1">ir a Acme</GoTo>
          <Routes>
            <Route path="/companies/:company_id" element={<InvestorCompany />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(document.title).toBe("Acme | CloudValley"));
    screen.getByText("ir a Beta").click();
    await waitFor(() => expect(document.title).toBe("Beta | CloudValley"));
    screen.getByText("ir a Acme").click();
    await waitFor(() => expect(document.title).toBe("Acme | CloudValley"));
  });
  it("el nombre se conserva al cambiar de pestaña, con atrás y adelante, y al entrar con ?tab=", async () => {
    const tabs = ["Métricas", "Updates", "Tareas", "Data Room", "Actividad", "Resumen"];
    const Atras = () => {
      const navigate = useNavigate();
      return (<><button onClick={() => navigate(-1)}>atras</button><button onClick={() => navigate(1)}>adelante</button></>);
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/companies/c1?tab=data-room"]}>
          <RouteTitle />
          <Atras />
          <GoTo to="/companies/c2?tab=metrics">ir a Beta</GoTo>
          <Routes>
            <Route path="/companies/:company_id" element={<InvestorCompany />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(document.title).toBe("Acme | CloudValley"));
    for (const t of tabs) {
      const btn = await screen.findByRole("button", { name: new RegExp(`^${t}`) });
      fireEvent.click(btn);
      await waitFor(() => expect(btn).toHaveAttribute("aria-current", "page"));
      expect(document.title).toBe("Acme | CloudValley");
    }
    screen.getByText("atras").click();
    await waitFor(() => expect(document.title).toBe("Acme | CloudValley"));
    screen.getByText("adelante").click();
    await waitFor(() => expect(document.title).toBe("Acme | CloudValley"));
    screen.getByText("ir a Beta").click();
    await waitFor(() => expect(document.title).toBe("Beta | CloudValley"));
    fireEvent.click(await screen.findByRole("button", { name: /^Updates/ }));
    expect(document.title).toBe("Beta | CloudValley");
  });
  it("una startup que no está en la sesión deja el título genérico", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/companies/zzz"]}>
          <RouteTitle />
          <Routes>
            <Route path="/companies/:company_id" element={<InvestorCompany />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(document.title).toBe("Startup | CloudValley"));
  });
});

describe("InvestorCompany: actividad con nombres largos (FND-38)", () => {
  it("el resumen de cada evento puede pasar a otra línea y se muestra completo como texto", async () => {
    const summary = "Cloud VC Inversiones Asociadas abrió el reporte <b>de octubre</b>";
    activityState.v = { ...activityState.v, events: [{ related_id: "r1", summary, occurred_at: "2026-10-20T12:00:00+00:00" }] };
    renderAt("/companies/c1?tab=activity");
    const el = await screen.findByText(summary);
    expect(el).toHaveClass("break-words");
    expect(el).not.toHaveClass("truncate");
    expect(el.querySelector("b")).toBeNull();
  });
});

describe("InvestorCompany: Volver según el origen (INV-31)", () => {
  const renderFrom = (state: unknown) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[{ pathname: "/companies/c1", search: "?tab=metrics", state }]}>
          <Routes>
            <Route path="/companies/:company_id" element={<InvestorCompany />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

  it("llegando desde Tareas vuelve a Tareas con sus filtros", async () => {
    renderFrom({ from: "/tasks?filtro=vencidas" });
    const link = await screen.findByRole("link", { name: /Volver a Tareas/ });
    expect(link).toHaveAttribute("href", "/tasks?filtro=vencidas");
  });

  it("sin origen cae al portfolio", async () => {
    renderFrom(null);
    expect(await screen.findByRole("link", { name: /Volver al portfolio/ })).toHaveAttribute("href", "/portfolio");
  });

  it("un origen externo no se usa", async () => {
    renderFrom({ from: "https://evil.com/tasks" });
    expect(await screen.findByRole("link", { name: /Volver al portfolio/ })).toHaveAttribute("href", "/portfolio");
  });
  it.each([
    ["/overview", /Volver al Resumen/, "/overview"],
    ["/reporting", /Volver a Reporting/, "/reporting"],
    ["/tasks?filtro=vencidas", /Volver a Tareas/, "/tasks?filtro=vencidas"],
    ["/portfolio", /Volver al portfolio/, "/portfolio"],
  ])("el origen %s se conserva al cambiar de pestaña", async (from, name, href) => {
    renderFrom({ from });
    expect(await screen.findByRole("link", { name })).toHaveAttribute("href", href);
    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    fireEvent.click(screen.getByRole("button", { name: "Tareas" }));
    expect(await screen.findByRole("link", { name })).toHaveAttribute("href", href);
  });
});
