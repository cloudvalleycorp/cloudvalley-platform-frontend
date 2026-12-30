import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";

// ADR-0083: "Necesitan atención" y "Tareas pendientes". Datos sintéticos y genéricos.
const st = vi.hoisted(() => ({
  companies: [] as { id: string; name: string }[],
  visible: null as string[] | null,
  reporting: {} as Record<string, unknown>,
  tasks: {} as Record<string, unknown>,
  reqs: {} as Record<string, unknown>,
  dash: {} as Record<string, unknown>,
  activity: {} as Record<string, unknown>,
  noFill: false,
  segmentId: undefined as string | undefined,
}));

vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1",
    portfolio_company_ids: st.companies.map((c) => c.id), portfolio_company_names: st.companies.map((c) => c.name), email: "a@b.c", is_owner: true,
  }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({
    segments: [], selectedSegmentId: st.segmentId, setSelectedSegmentId: vi.fn(),
    filteredCompanies: st.companies.filter((c) => !st.visible || st.visible.includes(c.id)),
  }),
}));
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => st.reqs }));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({ usePortfolioMetricsDashboard: () => st.dash }));
// Reporting devuelve una fila por startup visible: las que el test no define llegan como "al día", salvo noFill.
vi.mock("@/hooks/useReportingStatus", () => ({
  useReportingStatus: () => {
    const given = ((st.reporting as { rows?: { company_id: string }[] }).rows ?? []);
    if (st.noFill) return st.reporting;
    const ids = new Set(given.map((r) => r.company_id));
    const visible = st.companies.filter((c) => !st.visible || st.visible.includes(c.id));
    return { ...st.reporting, rows: [...given, ...visible.filter((c) => !ids.has(c.id)).map((c) => ({ company_id: c.id, company_name: c.name, status: "up_to_date" }))] };
  },
}));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => st.activity }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => st.tasks }));

const names = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, name: `Startup ${String.fromCharCode(65 + i)}` }));
const rrow = (company_id: string, status: string, company_name = "") => ({ company_id, company_name: company_name || `Startup ${String.fromCharCode(64 + Number(company_id.slice(1)))}`, status });
const trow = (id: string, company_id: string, extra: Record<string, unknown> = {}) => ({
  startup_task_id: id, company_id, company_name: "", title: `Tarea ${id}`, status: "open", criticality: "medium", due_date: null, is_overdue: false, ...extra,
});
const REQ = { requirement_id: "r1", name: "Clientes", mandatory: true, metric_class: "standard", value_type: "count", unit: "" };

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><InvestorOverview /><Where /></MemoryRouter>
    </QueryClientProvider>
  );
const attentionCard = () => screen.getByRole("heading", { name: "Necesitan atención" }).closest("section") as HTMLElement;
const tasksCard = () => screen.getByRole("heading", { name: "Tareas pendientes" }).closest("section") as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 11));
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => new Response(JSON.stringify(String(u).includes("entity=cohorts") ? { cohorts: [] } : { connections: [] })));
  st.companies = names(3);
  st.visible = null;
  st.noFill = false;
  st.segmentId = undefined;
  st.reporting = { rows: [], loading: false, isError: false, errorStatus: null, reload: vi.fn() };
  st.tasks = { tasks: [], total: 0, loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  st.reqs = { requirements: [REQ], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  st.dash = { rows: [], portfolioAggregates: {}, loading: false, failed: false, rateLimited: false, forbidden: false, refetch: vi.fn() };
  st.activity = { events: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
});
afterEach(() => vi.useRealTimers());

describe("Necesitan atención: filas", () => {
  it("una fila por startup con los motivos unidos, y mismo rótulo para missing y awaiting", () => {
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "awaiting_update"), rrow("c2", "missing_data"), rrow("c3", "up_to_date")] };
    st.tasks = { ...st.tasks as object, tasks: [trow("t1", "c1", { is_overdue: true }), trow("t2", "c1", { is_overdue: true })] };
    renderPage();
    const card = within(attentionCard());
    expect(card.getAllByRole("link")).toHaveLength(2);
    const first = card.getAllByRole("link")[0];
    expect(first).toHaveTextContent("Startup A");
    expect(first).toHaveTextContent("Sin update en noviembre");
    expect(first).toHaveTextContent("2 tareas vencidas");
    expect(card.getAllByText("Sin update en noviembre")).toHaveLength(2);
    expect(card.queryByText("Esperando update")).not.toBeInTheDocument();
  });

  it("orden: ambos motivos, vencidas, awaiting antes que missing, y por nombre", () => {
    st.companies = names(6);
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "missing_data"), rrow("c2", "awaiting_update"), rrow("c3", "missing_data"), rrow("c4", "awaiting_update")] };
    st.tasks = { ...st.tasks as object, tasks: [trow("t1", "c5", { is_overdue: true }), trow("t2", "c6", { is_overdue: true }), trow("t3", "c3", { is_overdue: true })] };
    renderPage();
    const order = within(attentionCard()).getAllByRole("link").map((l) => l.textContent?.slice(0, 9));
    // c3 (ambos), c5 y c6 (vencidas), c2 y c4 (dejaron de enviar), c1 (nunca envió)
    expect(order).toEqual(["Startup C", "Startup E", "Startup F", "Startup B", "Startup D", "Startup A"]);
  });

  it("filas de startups fuera del filtro no se cuentan ni se muestran", () => {
    st.visible = ["c1", "c2"];
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "awaiting_update"), rrow("c3", "awaiting_update")] };
    st.tasks = { ...st.tasks as object, tasks: [trow("t1", "c3", { is_overdue: true })] };
    renderPage();
    const card = within(attentionCard());
    expect(card.getAllByRole("link")).toHaveLength(1);
    expect(card.queryByText(/Startup C/)).not.toBeInTheDocument();
    expect(card.queryByText(/tarea.* vencida/)).not.toBeInTheDocument();
  });

  it("un clic por fila va al tab correcto y no hay enlace a Portfolio", () => {
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "awaiting_update"), rrow("c2", "awaiting_update")] };
    st.tasks = { ...st.tasks as object, tasks: [trow("t1", "c2", { is_overdue: true })] };
    renderPage();
    const links = within(attentionCard()).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/companies/c2?tab=tasks", "/companies/c1?tab=updates"]);
    expect(document.querySelector('a[href^="/portfolio"]')).toBeNull();
    fireEvent.click(links[1]);
    expect(screen.getByTestId("where")).toHaveTextContent("/companies/c1?tab=updates");
  });

  it("el nombre de la startup se pinta como texto", () => {
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "awaiting_update", "<img src=x onerror=1>")] };
    renderPage();
    expect(within(attentionCard()).getByText("<img src=x onerror=1>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("con más de 6 filas ofrece 'Ver todas (N)' que despliega en el lugar y 'Ver menos'", () => {
    st.companies = names(8);
    st.reporting = { ...st.reporting as object, rows: st.companies.map((c) => rrow(c.id, "awaiting_update")) };
    renderPage();
    const card = within(attentionCard());
    expect(card.getAllByRole("link")).toHaveLength(6);
    const more = card.getByRole("button", { name: "Ver todas (8)" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(card.getAllByRole("link")).toHaveLength(8);
    const less = card.getByRole("button", { name: "Ver menos" });
    expect(less).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(less);
    expect(card.getAllByRole("link")).toHaveLength(6);
  });

  it("con 7 filas se muestran todas, sin 'Ver todas'", () => {
    st.companies = names(7);
    st.reporting = { ...st.reporting as object, rows: st.companies.map((c) => rrow(c.id, "awaiting_update")) };
    renderPage();
    expect(within(attentionCard()).getAllByRole("link")).toHaveLength(7);
    expect(within(attentionCard()).queryByRole("button", { name: /Ver todas/ })).not.toBeInTheDocument();
  });

  it("con 6 filas o menos no aparece 'Ver todas'", () => {
    st.companies = names(6);
    st.reporting = { ...st.reporting as object, rows: st.companies.map((c) => rrow(c.id, "awaiting_update")) };
    renderPage();
    expect(within(attentionCard()).queryByRole("button", { name: /Ver todas/ })).not.toBeInTheDocument();
  });
});

describe("Necesitan atención: vacíos", () => {
  it("línea única si todas nunca enviaron y no hay vencidas", () => {
    st.reporting = { ...st.reporting as object, rows: st.companies.map((c) => rrow(c.id, "missing_data")) };
    renderPage();
    expect(screen.getByText("Todavía no tienes Updates de tus startups. Aquí verás cada mes las que no te envíen uno.")).toBeInTheDocument();
    expect(within(attentionCard()).queryAllByRole("link")).toHaveLength(0);
  });

  it("con filtro de segmento activo la línea habla de las startups de este filtro", () => {
    st.segmentId = "seg1";
    st.reporting = { ...st.reporting as object, rows: st.companies.map((c) => rrow(c.id, "missing_data")) };
    renderPage();
    expect(screen.getByText("Todavía no tienes Updates de las startups de este filtro. Aquí verás cada mes las que no te envíen uno.")).toBeInTheDocument();
    expect(screen.queryByText(/ninguna de tus startups/)).not.toBeInTheDocument();
  });

  it("con una sola startup la línea lleva su nombre", () => {
    st.companies = names(1);
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "missing_data")] };
    renderPage();
    expect(screen.getByText("Todavía no tienes Updates de Startup A. Aquí verás cada mes si no te envía uno.")).toBeInTheDocument();
  });

  it("si solo una de varias nunca envió, se muestra su fila y no la línea única", () => {
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "missing_data"), rrow("c2", "up_to_date"), rrow("c3", "up_to_date")] };
    renderPage();
    expect(within(attentionCard()).getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText(/Todavía no tienes Updates/)).not.toBeInTheDocument();
  });

  it("vacío con todo cargado", () => {
    renderPage();
    expect(screen.getByText("Todas tus startups te enviaron un Update desde el 1 de noviembre y no tienen tareas vencidas.")).toBeInTheDocument();
  });

  it("una startup nueva sin datos de Reporting no genera fila ni error", () => {
    st.companies = names(1);
    renderPage();
    expect(within(attentionCard()).queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Necesitan atención: errores", () => {
  it("si falla Reporting no afirma el vacío, muestra la línea y su Reintentar reintenta", () => {
    st.reporting = { ...st.reporting as object, isError: true, errorStatus: 500 };
    renderPage();
    const card = within(attentionCard());
    expect(card.getByText(/No pudimos revisar los Updates de tus startups/)).toBeInTheDocument();
    expect(screen.queryByText(/Todas (tus|las) startups/)).not.toBeInTheDocument();
    fireEvent.click(card.getByRole("button", { name: "Reintentar" }));
    expect((st.reporting as { reload: ReturnType<typeof vi.fn> }).reload).toHaveBeenCalledTimes(1);
  });

  it("con error parcial muestra las filas que cargaron más la línea", () => {
    st.tasks = { ...st.tasks as object, isError: true, errorStatus: 500 };
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "awaiting_update")] };
    renderPage();
    const card = within(attentionCard());
    expect(card.getAllByRole("link")).toHaveLength(1);
    expect(card.getByText(/No pudimos revisar las tareas vencidas/)).toBeInTheDocument();
    expect(card.queryByText(/Todavía no tienes Updates/)).not.toBeInTheDocument();
  });

  it.each([403, 429, 500])("un %s en las tareas cuenta como fuente fallida", (code) => {
    st.tasks = { ...st.tasks as object, isError: true, errorStatus: code };
    renderPage();
    expect(within(attentionCard()).getByText(/No pudimos revisar las tareas vencidas/)).toBeInTheDocument();
    expect(screen.queryByText(/Todas (tus|las) startups/)).not.toBeInTheDocument();
  });

  it("si fallan las dos fuentes, la tarjeta es un LoadError con Reintentar que reintenta las dos", () => {
    st.reporting = { ...st.reporting as object, isError: true, errorStatus: 500 };
    st.tasks = { ...st.tasks as object, isError: true, errorStatus: 500 };
    renderPage();
    const alert = within(attentionCard()).getByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar las startups que necesitan atención");
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect((st.reporting as { reload: ReturnType<typeof vi.fn> }).reload).toHaveBeenCalledTimes(1);
    expect((st.tasks as { retry: ReturnType<typeof vi.fn> }).retry).toHaveBeenCalledTimes(1);
  });

  it("total mayor que lo cargado con la última vencida avisa, ofrece Ver todas en Tareas y no afirma el vacío", () => {
    st.tasks = { ...st.tasks as object, tasks: [trow("t1", "c1", { is_overdue: true }), trow("t2", "c1", { is_overdue: true })], total: 250 };
    renderPage();
    expect(within(attentionCard()).getByText(/Revisamos las primeras 2 tareas y puede haber más vencidas\./)).toBeInTheDocument();
    fireEvent.click(within(attentionCard()).getByRole("button", { name: "Ver todas en Tareas" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/tasks");
    expect(screen.queryByText(/Todas (tus|las) startups/)).not.toBeInTheDocument();
  });

  it("el fallo de requisitos no muestra el vacío de 'marcadas como obligatorias'", () => {
    st.reqs = { ...st.reqs as object, requirements: [], isError: true, errorStatus: 500 };
    renderPage();
    expect(screen.queryByText(/marcadas como obligatorias/)).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByText(/No pudimos cargar las métricas obligatorias/).closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Reintentar" }));
    expect((st.reqs as { retry: ReturnType<typeof vi.fn> }).retry).toHaveBeenCalledTimes(1);
  });

  it("KPIs: el 429 del dashboard tiene su propio texto", () => {
    st.dash = { ...st.dash as object, rateLimited: true };
    renderPage();
    expect(screen.getByText("Hay demasiadas consultas seguidas. Espera un momento y reintenta.")).toBeInTheDocument();
  });

  it.each([["failed", 500], ["rateLimited", 429]])("KPIs: %s del dashboard muestra LoadError con Reintentar", (flag) => {
    st.dash = { ...st.dash as object, [flag]: true };
    renderPage();
    const alert = screen.getByText(/No pudimos cargar los indicadores del portfolio/).closest("[role=alert]") as HTMLElement;
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect((st.dash as { refetch: ReturnType<typeof vi.fn> }).refetch).toHaveBeenCalledTimes(1);
  });

  it("KPIs: forbidden del dashboard muestra LoadError sin Reintentar (AUD-586)", () => {
    st.dash = { ...st.dash as object, forbidden: true };
    renderPage();
    const alert = screen.getByText(/No pudimos cargar los indicadores del portfolio/).closest("[role=alert]") as HTMLElement;
    expect(within(alert).queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("Updates recientes: un fallo muestra LoadError y Reintentar", () => {
    st.activity = { ...st.activity as object, isError: true, errorStatus: 500 };
    renderPage();
    expect(screen.queryByText("Todavía no hay updates.")).not.toBeInTheDocument();
    const alert = screen.getByText(/No pudimos cargar los Updates recientes/).closest("[role=alert]") as HTMLElement;
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect((st.activity as { retry: ReturnType<typeof vi.fn> }).retry).toHaveBeenCalledTimes(1);
  });
});

describe("Tareas pendientes (INV-11)", () => {
  it("muestra la startup bajo el título y una sola píldora; sin fecha usa la criticidad", () => {
    st.tasks = { ...st.tasks as object, total: 2, tasks: [
      trow("t1", "c1", { company_name: "Startup A", due_date: "2026-11-03", is_overdue: true }),
      trow("t2", "c2", { company_name: "<img src=x onerror=1>", criticality: "critical" }),
    ] };
    renderPage();
    const card = within(tasksCard());
    const b1 = card.getByRole("link", { name: "Abrir tareas de Startup A: Tarea t1" });
    expect(b1).toHaveTextContent("Startup A");
    expect(b1).toHaveTextContent("Venció el 3 de noviembre");
    const b2 = card.getByRole("link", { name: /Abrir tareas de <img src=x onerror=1>: Tarea t2/ });
    expect(b2).toHaveTextContent("Crítica");
    expect(document.querySelector("img")).toBeNull();
  });

  it("con fecha futura dice 'Vence el ...'", () => {
    st.tasks = { ...st.tasks as object, total: 1, tasks: [trow("t1", "c1", { due_date: "2026-12-20" })] };
    renderPage();
    expect(within(tasksCard()).getByText("Vence el 20 de diciembre")).toBeInTheDocument();
  });

  it("orden: vencidas, luego fecha, sin fecha al final", () => {
    st.tasks = { ...st.tasks as object, total: 4, tasks: [
      trow("sinfecha", "c1"),
      trow("tarde", "c1", { due_date: "2026-12-30" }),
      trow("pronto", "c1", { due_date: "2026-12-15" }),
      trow("vencida", "c1", { due_date: "2026-12-01", is_overdue: true }),
    ] };
    renderPage();
    const titles = within(tasksCard()).getAllByRole("link").map((b) => b.getAttribute("aria-label")?.split(": ")[1]);
    expect(titles).toEqual(["Tarea vencida", "Tarea pronto", "Tarea tarde", "Tarea sinfecha"]);
  });

  it("el clic lleva a la pestaña de tareas de la startup", () => {
    st.tasks = { ...st.tasks as object, total: 1, tasks: [trow("t1", "c2")] };
    renderPage();
    fireEvent.click(within(tasksCard()).getByRole("link", { name: /Abrir tareas de/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/companies/c2?tab=tasks");
  });

  it("tareas de startups fuera del filtro no se muestran", () => {
    st.visible = ["c1"];
    st.tasks = { ...st.tasks as object, total: 2, tasks: [trow("t1", "c1"), trow("t2", "c2")] };
    renderPage();
    expect(within(tasksCard()).queryByText("Tarea t2")).not.toBeInTheDocument();
    expect(within(tasksCard()).getByText("Tarea t1")).toBeInTheDocument();
  });
});

describe("ADR-0083: ajustes de revisión", () => {
  it("total mayor que lo cargado pero la última tarea no vencida: sin aviso de parcial", () => {
    st.tasks = { ...st.tasks as object, total: 250, tasks: [trow("t1", "c1", { is_overdue: true }), trow("t2", "c1")] };
    renderPage();
    expect(screen.queryByText(/puede haber más vencidas/)).not.toBeInTheDocument();
  });

  it("una startup visible sin fila de Reporting no permite el vacío y se nombra", () => {
    st.noFill = true;
    st.reporting = { ...st.reporting as object, rows: [rrow("c1", "up_to_date"), rrow("c2", "up_to_date")] };
    renderPage();
    expect(screen.queryByText(/Todas tus startups te enviaron/)).not.toBeInTheDocument();
    expect(within(attentionCard()).getByText(/No pudimos revisar los Updates de Startup C\./)).toBeInTheDocument();
  });

  it("todas sin Update y una tarea vencida: línea única y una sola fila, sin la píldora de Update", () => {
    st.reporting = { ...st.reporting as object, rows: st.companies.map((c) => rrow(c.id, "missing_data")) };
    st.tasks = { ...st.tasks as object, total: 1, tasks: [trow("t1", "c2", { is_overdue: true })] };
    renderPage();
    const card = within(attentionCard());
    expect(card.getByText(/Todavía no tienes Updates de tus startups/)).toBeInTheDocument();
    const links = card.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("1 tarea vencida");
    expect(links[0]).not.toHaveTextContent("Sin update");
  });

  it("lo mismo con las tareas fallidas: línea única más el aviso, sin filas", () => {
    st.reporting = { ...st.reporting as object, rows: st.companies.map((c) => rrow(c.id, "missing_data")) };
    st.tasks = { ...st.tasks as object, isError: true, errorStatus: 500 };
    renderPage();
    const card = within(attentionCard());
    expect(card.getByText(/Todavía no tienes Updates de tus startups/)).toBeInTheDocument();
    expect(card.getByText(/No pudimos revisar las tareas vencidas/)).toBeInTheDocument();
    expect(card.queryAllByRole("link")).toHaveLength(0);
  });

  it("vacío con filtro activo habla de las startups del filtro", () => {
    st.visible = ["c1", "c2"];
    st.segmentId = "seg1";
    renderPage();
    expect(screen.getByText("Todas las startups de este filtro te enviaron un Update desde el 1 de noviembre y no tienen tareas vencidas.")).toBeInTheDocument();
  });

  it("con más de 6 tareas abiertas ofrece Ver todas en Tareas", () => {
    st.tasks = { ...st.tasks as object, total: 7, tasks: Array.from({ length: 7 }, (_, i) => trow(`t${i}`, "c1")) };
    renderPage();
    expect(within(tasksCard()).getByRole("link", { name: "Ver todas en Tareas" })).toHaveAttribute("href", "/tasks");
  });

  it("vacío de tareas con lista parcial no afirma que no hay", () => {
    st.tasks = { ...st.tasks as object, total: 120, tasks: [trow("d1", "c1", { status: "done" })] };
    renderPage();
    expect(within(tasksCard()).getByText("No hay tareas abiertas entre las primeras 1 que revisamos.")).toBeInTheDocument();
    expect(within(tasksCard()).getByRole("link", { name: "Ver todas en Tareas" })).toBeInTheDocument();
  });

  it("una tarea terminada no se cuenta ni se muestra", () => {
    st.tasks = { ...st.tasks as object, total: 1, tasks: [trow("d1", "c1", { status: "done", is_overdue: true })] };
    renderPage();
    expect(within(attentionCard()).queryAllByRole("link")).toHaveLength(0);
    expect(within(tasksCard()).queryByText("Tarea d1")).not.toBeInTheDocument();
  });

  it("sin nombre en ningún lado dice 'Startup sin nombre'", () => {
    st.companies = [{ id: "c1", name: "" }];
    st.tasks = { ...st.tasks as object, total: 1, tasks: [trow("t1", "c1", { is_overdue: true })] };
    renderPage();
    expect(within(attentionCard()).getByText("Startup sin nombre")).toBeInTheDocument();
    expect(attentionCard().textContent).not.toContain("Sin dato");
  });

  it("el contenedor aria-live de avisos está siempre montado", () => {
    renderPage();
    expect(attentionCard().querySelector("[aria-live=polite]")).not.toBeNull();
  });
});

describe("Tareas pendientes en pantallas angostas", () => {
  it("la píldora puede bajar de línea para que el título no se corte", () => {
    st.tasks = { ...st.tasks as object, tasks: [trow("t1", "c1", { due_date: "2026-12-20" })], total: 1 };
    renderPage();
    const link = within(tasksCard()).getByRole("link", { name: /Abrir tareas de Startup A/ });
    expect(link.className).toContain("flex-wrap");
    expect(within(link).getByText("Tarea t1").parentElement?.className).not.toContain("flex-1");
  });
});
