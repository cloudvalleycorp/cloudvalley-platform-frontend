import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Reporting from "@/pages/Reporting";
import ReportEditor from "@/pages/ReportEditor";
import { resetReadOnly, setPlanAccess } from "@/lib/readOnly";

// B8-01 / D57: un miembro de la startup (rol user sin is_owner) crea y edita borradores de reportes.
// Publicar, compartir, privacidad y eliminar siguen siendo del dueño (o del miembro con el interruptor publish, D72).

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: false }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: auth.is_owner, loading: false, user: { id: "u1" }, email: "a@b.c" }),
}));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: {}, skipped: [], loading: false, error: false, retry: vi.fn() }),
}));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
// Interruptores del equipo apagados (valor por defecto de D57): el miembro no corrige valores ni publica.
vi.mock("@/hooks/useMemberPermissions", () => ({ useMemberPermissions: () => ({ permissions: { edit_values: false, publish: false }, loading: false }) }));
vi.mock("@/components/metrics/ReportSectionView", () => ({ ReportSectionView: () => <div>vista de sección</div> }));
vi.mock("@/components/metrics/UnitGroupCharts", () => ({ UnitGroupCharts: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("@/components/metrics/ReportAnalyticsSheet", () => ({ ReportAnalyticsSheet: () => null }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const LIST_ITEM = { report_id: "r1", name: "Reporte de octubre", period: "2026-10", updated_at: "2026-10-30T10:00:00Z", published_version: null };
const CAC = { metric_id: "m_cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", formula_expression: null, unit: "USD", display_order: 1, active: true };
const REPORT = {
  name: "Reporte de octubre",
  period: "2026-10",
  updated_at: "2026-10-30T10:00:00Z",
  published_version: null,
  has_unpublished_changes: false,
  sections: [{ title: "Adquisición", subtitle: null, blocks: [{ metric_id: "m_cac" }] }],
};

type Calls = { path: string; method: string; body: unknown }[];
function mockFetch(opts: { reports?: unknown[]; hasValues?: boolean } = {}): Calls {
  const calls: Calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url).split("?")[0];
      calls.push({ path, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
      if (path.endsWith("/list-financial-reports")) return json({ reports: opts.reports ?? [] });
      if (path.endsWith("/list-financial-report-shares")) return json({ error: "No autorizado" }, 403);
      if (path.endsWith("/get-my-organization")) return json({ member_permissions: { edit_values: false, publish: false } });
      if (path.endsWith("/get-financial-report")) return json(REPORT);
      if (path.endsWith("/update-financial-report")) return json({ ok: true });
      if (path.endsWith("/list-metrics")) return json({ metrics: [CAC] });
      if (path.endsWith("/list-records")) return json({ records: opts.hasValues === false ? [] : [{ period: "2026-10", revenue: 1 }] });
      if (path.endsWith("/list-connections")) return json({}, 403);
      return json({});
    })
  );
  return calls;
}

function renderReporting(path = "/reporting") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Reporting />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function renderEditor(path = "/reporting/r1") {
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

beforeEach(() => {
  auth.is_owner = false;
  resetReadOnly();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  resetReadOnly();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Reporting: el miembro crea borradores (D57)", () => {
  it("con reportes ve 'Nuevo reporte' habilitado, entra a 'Editar' y no ve Eliminar", async () => {
    mockFetch({ reports: [LIST_ITEM] });
    renderReporting();
    expect(await screen.findByText("Reporte de octubre")).toBeInTheDocument();
    const nuevo = screen.getByRole("button", { name: "Nuevo reporte" });
    expect(nuevo).toBeEnabled();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar reporte/ })).not.toBeInTheDocument();
    fireEvent.click(nuevo);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("sin reportes el vacío ofrece 'Crear reporte' y no dice que los crea el dueño", async () => {
    mockFetch({ reports: [] });
    renderReporting();
    expect(await screen.findByText(/Todavía no hay reportes/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear reporte" })).toBeInTheDocument();
    expect(screen.queryByText(/Los crea el dueño/)).not.toBeInTheDocument();
  });

  it("sin valores cargados el vacío le ofrece cargar métricas (cargar un valor nuevo no exige edit_values)", async () => {
    mockFetch({ reports: [], hasValues: false });
    renderReporting();
    expect(await screen.findByText(/Todavía no hay métricas para un reporte/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cargar métricas" })).toBeInTheDocument();
  });

  it("el enlace ?nuevo=1 le abre el diálogo de creación", async () => {
    mockFetch({ reports: [LIST_ITEM] });
    renderReporting("/reporting?nuevo=1");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("en solo lectura no puede crear: 'Nuevo reporte' deshabilitado y el vacío explica por qué", async () => {
    setPlanAccess("read_only", "no_plan");
    mockFetch({ reports: [LIST_ITEM] });
    const { unmount } = renderReporting();
    expect(await screen.findByText("Reporte de octubre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo reporte" })).toBeDisabled();
    unmount();

    mockFetch({ reports: [] });
    renderReporting();
    expect(await screen.findByText(/Todavía no hay reportes/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear reporte" })).not.toBeInTheDocument();
    expect(screen.getByText(/Tu startup está en solo lectura/)).toBeInTheDocument();
  });

  it("el dueño sigue igual: 'Nuevo reporte' y Eliminar", async () => {
    auth.is_owner = true;
    mockFetch({ reports: [LIST_ITEM] });
    renderReporting();
    expect(await screen.findByText("Reporte de octubre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo reporte" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Eliminar reporte Reporte de octubre" })).toBeInTheDocument();
  });
});

describe("ReportEditor: el miembro edita el borrador y no publica (D57)", () => {
  it("abre en edición, renombra y guarda el borrador contra update-financial-report", async () => {
    const calls = mockFetch();
    renderEditor();
    expect(await screen.findByRole("group", { name: "Modo del reporte" })).toBeInTheDocument();
    const nameField = screen.getByLabelText("Nombre del reporte");
    fireEvent.change(nameField, { target: { value: "Board octubre" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith("/update-financial-report"))).toBe(true));
    const update = calls.find((c) => c.path.endsWith("/update-financial-report"));
    expect(update?.method).toBe("POST");
    expect(update?.body).toMatchObject({ report_id: "r1", name: "Board octubre" });
    expect(screen.getByRole("button", { name: "Agregar sección" })).toBeInTheDocument();
  });

  it("no ve publicar, compartir ni la actividad, y no pide la lista de compartidos", async () => {
    const calls = mockFetch();
    renderEditor();
    await screen.findByRole("group", { name: "Modo del reporte" });
    expect(await screen.findByTestId("send-blocked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar versión/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actividad" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith("/list-financial-report-shares"))).toBe(false);
  });

  it("con cambios sin guardar el navegador avisa al salir", async () => {
    mockFetch();
    renderEditor();
    fireEvent.change(await screen.findByLabelText("Nombre del reporte"), { target: { value: "Otro nombre" } });
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("en vista previa no le dice que las secciones las agrega otra persona", async () => {
    mockFetch();
    renderEditor("/reporting/r1?modo=vista-previa");
    expect(await screen.findByText("vista de sección")).toBeInTheDocument();
    expect(screen.queryByText(/Las agrega quien administra tu startup/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Las suma quien administra tu startup/)).not.toBeInTheDocument();
  });
});
