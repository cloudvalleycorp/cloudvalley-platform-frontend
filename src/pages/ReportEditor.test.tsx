import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import ReportEditor from "@/pages/ReportEditor";

// El header real vive en AppLayout: el mock reproduce solo su botón Asistente, que llama a onAssistantOpen como el real.
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children, onAssistantOpen }: { children: React.ReactNode; onAssistantOpen?: () => void }) => (
    <div>
      <header>
        <button type="button" onClick={onAssistantOpen}>Asistente</button>
      </header>
      {children}
    </div>
  ),
}));
const auth = vi.hoisted(() => ({ is_owner: true }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: auth.is_owner, loading: false, user: { id: "u1" } }),
}));
const calc = vi.hoisted(() => ({ rawLoading: false, rawFailure: null as "forbidden" | "error" | null, evaluating: false, evalError: false }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {}, loading: calc.rawLoading, failure: calc.rawFailure }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: {}, skipped: [], loading: calc.evaluating, error: calc.evalError, retry: vi.fn() }),
}));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
const settingsMock = vi.hoisted(() => ({ value: { settings: { number_format: "es" } as { number_format: "es" | "en" | null } | null, isLoading: false } }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => settingsMock.value }));
vi.mock("@/hooks/useMemberPermissions", () => ({ useMemberPermissions: () => ({ permissions: null, loading: false }) }));
vi.mock("@/components/metrics/ReportSectionView", () => ({ ReportSectionView: () => <div>vista de sección</div> }));
vi.mock("@/components/metrics/UnitGroupCharts", () => ({ UnitGroupCharts: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({
  PlatformAgentPanel: ({ open, surface }: { open: boolean; surface: string }) => (open ? <div role="complementary" aria-label="panel del Asistente">{surface}</div> : null),
}));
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
  settingsMock.value = { settings: { number_format: "es" }, isLoading: false };
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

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
    const loc = stubLocation("/reporting/r1", "?mode=edit");
    try {
      mockFetch({ report: () => json({}, 401) });
      renderPage("/reporting/r1?mode=edit");
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/reporting/r1?mode=edit")}`));
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("No se encontró el reporte.")).not.toBeInTheDocument();
    } finally { loc.restore(); }
  });

  it("una pantalla en error no lanza el aviso del navegador al salir (nada sin guardar)", async () => {
    mockFetch({ report: () => json({}, 500) });
    renderPage();
    await screen.findByRole("alert");
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });

  it("con el reporte cargado y sin cambios tampoco avisa", async () => {
    mockFetch();
    renderPage();
    await screen.findByLabelText("Adquisición");
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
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

describe("ReportEditor: Asistente en la barra superior (FND-28)", () => {
  it("la barra del reporte no tiene un botón Asistente propio y el del header abre el panel del editor", async () => {
    mockFetch();
    renderPage();
    expect(await screen.findByLabelText("Adquisición")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "Asistente" });
    expect(buttons).toHaveLength(1);
    expect(buttons[0].closest("header")).not.toBeNull();
    expect(screen.queryByRole("complementary", { name: "panel del Asistente" })).not.toBeInTheDocument();
    fireEvent.click(buttons[0]);
    expect(screen.getByRole("complementary", { name: "panel del Asistente" })).toHaveTextContent("report_editor");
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
    expect(await screen.findByRole("alert")).toHaveTextContent("con quién has compartido el reporte");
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

describe("ReportEditor: formato de numeración en las tarjetas (ADR-0069)", () => {
  const records = () => json({ records: [{ period: "2026-10", mrr: 84000, cac: 1200 }] });

  it.each([
    ["es", "$84.000"],
    ["en", "$84,000"],
    [null, "$84.000"],
  ] as const)("con formato %s la tarjeta dice %s", async (nf, expected) => {
    settingsMock.value = { settings: { number_format: nf }, isLoading: false };
    mockFetch({ records });
    renderPage();
    expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0);
    expect(screen.queryAllByRole("status").filter((s) => /Cargando el valor/.test(s.textContent ?? ""))).toHaveLength(0);
  });

  it.each([
    ["es", "Sube 5% frente a septiembre"],
    ["en", "Sube 5% frente a septiembre"],
  ] as const)("con formato %s la variación lleva un decimal fijo: %s", async (nf, expected) => {
    settingsMock.value = { settings: { number_format: nf }, isLoading: false };
    mockFetch({ records: () => json({ records: [{ period: "2026-09", mrr: 80000, cac: 1200 }, { period: "2026-10", mrr: 84000, cac: 1200 }] }) });
    renderPage();
    expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0);
  });

  it("mientras carga el formato no hay cifras: muestra el skeleton de la tarjeta", async () => {
    settingsMock.value = { settings: null, isLoading: true };
    mockFetch({ records });
    renderPage();
    await screen.findByLabelText("Adquisición");
    // Un solo anuncio por grilla (no uno por tarjeta) y las tarjetas muestran su skeleton.
    expect(screen.getAllByRole("status").some((s) => /Cargando los valores de las métricas/.test(s.textContent ?? ""))).toBe(true);
    expect(document.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\$84[.,]000/)).toBeNull();
  });
});

describe("ReportEditor: exportar PDF sin contenido", () => {
  it("sin secciones el botón está desactivado y explica qué falta", async () => {
    mockFetch({ report: () => json({ ...REPORT, sections: [] }) });
    renderPage();
    expect(await screen.findByRole("button", { name: "Exportar PDF" })).toBeDisabled();
    expect(screen.getByText("Agrega una sección para exportar el PDF.")).toBeInTheDocument();
  });

  it("con secciones sin métricas ni nota también está desactivado", async () => {
    mockFetch({ report: () => json({ ...REPORT, sections: [{ title: "Vacía", subtitle: null, blocks: [] }] }) });
    renderPage();
    expect(await screen.findByRole("button", { name: "Exportar PDF" })).toBeDisabled();
    expect(screen.getByText("Agrega una métrica o una nota a una sección para exportar el PDF.")).toBeInTheDocument();
  });

  it("mientras se calculan las métricas el botón está desactivado y dice Calculando", async () => {
    calc.evaluating = true;
    try {
      mockFetch({});
      renderPage("/reporting/r1?period=2026-10");
      const button = await screen.findByRole("button", { name: "Calculando…" });
      expect(button).toBeDisabled();
    } finally {
      calc.evaluating = false;
    }
  });

  it("si el cálculo de métricas falla el PDF queda bloqueado con un mensaje", async () => {
    calc.evalError = true;
    try {
      mockFetch({});
      renderPage("/reporting/r1?period=2026-10");
      expect(await screen.findByRole("button", { name: "Exportar PDF" })).toBeDisabled();
      expect(screen.getByText(/No pudimos calcular algunas métricas/)).toBeInTheDocument();
    } finally {
      calc.evalError = false;
    }
  });

  it("con cambios sin publicar el PDF se rotula Borrador, no Versión N", async () => {
    const bodies: { html: string }[] = [];
    vi.stubGlobal("open", vi.fn(() => null));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = String(url).split("?")[0];
        if (path.endsWith("/get-financial-report")) return json({ ...REPORT, published_version: 2, has_unpublished_changes: true });
        if (path.endsWith("/list-metrics")) return json({ metrics: [CAC, MRR] });
        if (path.endsWith("/export-report-pdf")) {
          bodies.push(JSON.parse(String(init?.body)));
          return json({ download_url: "https://files.example.com/r.pdf" });
        }
        return json({ records: [], connections: [], shares: [] });
      })
    );
    renderPage("/reporting/r1?period=2026-10");
    fireEvent.click(await screen.findByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].html).toContain("Borrador · Página");
    expect(bodies[0].html).not.toContain("Versión 2");
  });

  it("el PDF no lleva las secciones vacías", async () => {
    const bodies: { html: string }[] = [];
    vi.stubGlobal("open", vi.fn(() => null));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = String(url).split("?")[0];
        if (path.endsWith("/get-financial-report"))
          return json({ ...REPORT, sections: [...REPORT.sections, { title: "Sección hueca", subtitle: null, blocks: [] }] });
        if (path.endsWith("/list-metrics")) return json({ metrics: [CAC, MRR] });
        if (path.endsWith("/export-report-pdf")) {
          bodies.push(JSON.parse(String(init?.body)));
          return json({ download_url: "https://files.example.com/r.pdf" });
        }
        return json({ records: [], connections: [], shares: [] });
      })
    );
    renderPage("/reporting/r1?period=2026-10");
    fireEvent.click(await screen.findByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].html).toContain("Adquisición");
    expect(bodies[0].html).not.toContain("Sección hueca");
  });
});

describe("ReportEditor: compartir con un fondo (D55)", () => {
  const CONN = { connection_id: "k1", counterpart_name: "Fondo Norte", status: "connected" };
  const PUBLISHED = { ...REPORT, published_version: 2 };
  const sentShare: Record<string, unknown>[] = [];

  function mockShareFetch(opts: {
    shares?: unknown[];
    shareResponse?: () => Response;
    published?: typeof PUBLISHED;
    onUnshare?: () => void;
  }) {
    sentShare.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = String(url).split("?")[0];
        if (path.endsWith("/get-financial-report")) return json(opts.published ?? PUBLISHED);
        if (path.endsWith("/list-metrics")) return json({ metrics: [CAC, MRR] });
        if (path.endsWith("/list-records")) return json({ records: [] });
        if (path.endsWith("/list-connections")) return json({ connections: [CONN] });
        if (path.endsWith("/list-financial-report-shares")) return json({ shares: opts.shares ?? [] });
        if (path.endsWith("/unshare-financial-report")) {
          opts.onUnshare?.();
          return json({ success: true });
        }
        if (path.endsWith("/share-financial-report")) {
          sentShare.push(JSON.parse(String(init?.body)));
          return (opts.shareResponse ?? (() => json({ report_id: "r1", connection_id: "k1", version: 2, version_id: "v2", mode: JSON.parse(String(init?.body)).mode ?? "live", mode_chosen: true })))();
        }
        return json({});
      })
    );
  }

  const share = (extra: Record<string, unknown> = {}) => ({
    report_id: "r1",
    report_name: "Reporte de octubre",
    connection_id: "k1",
    counterpart_name: "Fondo Norte",
    ...extra,
  });

  it("Con datos actualizados viene preseleccionado y viaja a la API al compartir", async () => {
    mockShareFetch({});
    renderPage();
    const live = await screen.findByRole("radio", { name: /Con datos actualizados/ });
    expect(live).toBeChecked();
    fireEvent.click(await screen.findByRole("switch", { name: "Compartir con Fondo Norte" }));
    await waitFor(() => expect(sentShare).toHaveLength(1));
    expect(sentShare[0]).toMatchObject({ report_id: "r1", connection_id: "k1", version: 2, mode: "live" });
    expect(await screen.findByText("Modo:", { exact: false })).toBeInTheDocument();
  });

  it("elegir Como lo enviaste antes de compartir también viaja", async () => {
    mockShareFetch({});
    renderPage();
    fireEvent.click(await screen.findByRole("radio", { name: /Como lo enviaste/ }));
    fireEvent.click(await screen.findByRole("switch", { name: "Compartir con Fondo Norte" }));
    await waitFor(() => expect(sentShare).toHaveLength(1));
    expect(sentShare[0]).toMatchObject({ mode: "fixed" });
  });

  it("sin soporte del backend (shares sin mode) no ofrece el selector y comparte como siempre", async () => {
    mockShareFetch({ shares: [share()] });
    renderPage();
    await screen.findByRole("switch", { name: "Compartir con Fondo Norte" });
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin modo elegido")).not.toBeInTheDocument();
  });

  it("un share anterior sin modo elegido se marca y se puede elegir con un clic", async () => {
    mockShareFetch({ shares: [share({ mode: "live", mode_chosen: false, version_id: null })] });
    renderPage();
    expect(await screen.findByText("Sin modo elegido")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Elegir Como lo enviaste para Fondo Norte" }));
    await waitFor(() => expect(sentShare).toHaveLength(1));
    expect(sentShare[0]).toMatchObject({ connection_id: "k1", mode: "fixed", version: 2 });
    await waitFor(() => expect(screen.queryByText("Sin modo elegido")).not.toBeInTheDocument());
  });

  it("un share fixed sin snapshot avisa y ofrece publicar", async () => {
    mockShareFetch({ shares: [share({ mode: "fixed", mode_chosen: true, snapshot_missing: true, version_id: "v1" })] });
    renderPage();
    expect(await screen.findByText("Falta enviar una versión nueva para que el fondo lo vea")).toBeInTheDocument();
    const publish = screen.getAllByRole("button", { name: "Publicar versión 3" });
    expect(publish.length).toBeGreaterThan(0);
  });

  it("si el servidor pide una versión nueva (snapshot_required) no dice que se compartió", async () => {
    mockShareFetch({
      shares: [share({ mode: "live", mode_chosen: true })],
      shareResponse: () => json({ code: "snapshot_required", error: "x" }, 409),
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar a Como lo enviaste para Fondo Norte" }));
    await waitFor(() => expect(sentShare).toHaveLength(1));
    // sigue marcado Con datos actualizados: el estado refleja lo que el servidor confirmó
    expect(await screen.findByRole("heading", { name: "Publicar versión 3" })).toBeInTheDocument();
    expect(screen.getByText(/Con datos actualizados/, { selector: "p" })).toBeInTheDocument();
  });

  it("un error al compartir no cambia el estado mostrado", async () => {
    mockShareFetch({ shareResponse: () => json({ error: "boom" }, 500) });
    renderPage();
    const sw = await screen.findByRole("switch", { name: "Compartir con Fondo Norte" });
    fireEvent.click(sw);
    await waitFor(() => expect(sentShare).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Compartir con Fondo Norte" })).not.toBeChecked());
  });

  it("al apagar el fondo explica qué pasa con lo que ya vio", async () => {
    mockShareFetch({ shares: [share({ mode: "live", mode_chosen: true })] });
    renderPage();
    await screen.findByRole("switch", { name: "Compartir con Fondo Norte" });
    expect(screen.getByText(/El fondo deja de verlo\. Lo que ya vio o descargó no se puede borrar\./)).toBeInTheDocument();
  });

  it("FND-21: dejar de compartir pide confirmación y no se aplica hasta confirmar", async () => {
    const onUnshare = vi.fn();
    mockShareFetch({ shares: [share({ mode: "live", mode_chosen: true })], onUnshare });
    renderPage();
    fireEvent.click(await screen.findByRole("switch", { name: "Compartir con Fondo Norte" }));
    expect(await screen.findByText("¿Dejar de compartir con Fondo Norte?")).toBeInTheDocument();
    expect(onUnshare).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dejar de compartir" }));
    await waitFor(() => expect(onUnshare).toHaveBeenCalledTimes(1));
  });

  it("el texto visible no usa los nombres internos", async () => {
    mockShareFetch({ shares: [share({ mode: "fixed", mode_chosen: true, snapshot_missing: true })] });
    const { container } = renderPage();
    await screen.findByRole("switch", { name: "Compartir con Fondo Norte" });
    expect(container.textContent).not.toMatch(/snapshot|\blive\b|\bfixed\b|congelad/i);
  });
});

describe("ReportEditor: jerarquía de la elección de modo", () => {
  it("el selector de arriba dice que vale para los próximos fondos y un fondo ya compartido solo ofrece Cambiar a", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = String(url).split("?")[0];
        if (path.endsWith("/get-financial-report")) return json({ ...REPORT, published_version: 2 });
        if (path.endsWith("/list-metrics")) return json({ metrics: [CAC, MRR] });
        if (path.endsWith("/list-connections")) return json({ connections: [{ connection_id: "k1", counterpart_name: "Fondo Norte", status: "connected" }] });
        if (path.endsWith("/list-financial-report-shares"))
          return json({ shares: [{ report_id: "r1", report_name: "x", connection_id: "k1", counterpart_name: "Fondo Norte", mode: "live", mode_chosen: true }] });
        return json({ records: [] });
      })
    );
    renderPage();
    expect(await screen.findByText(/Para los fondos que compartas de ahora en adelante/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cambiar a Como lo enviaste para Fondo Norte" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Elegir/ })).not.toBeInTheDocument();
  });
});

describe("ReportEditor: un solo bloque Enviar al fondo (D69)", () => {
  const CONN = { connection_id: "k1", counterpart_name: "Fondo Norte", status: "connected" };

  function mockMember(org: unknown, extra: (path: string) => Response | null = () => null) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = String(url).split("?")[0];
        const e = extra(path);
        if (e) return e;
        if (path.endsWith("/get-my-organization")) return json(org);
        if (path.endsWith("/get-financial-report")) return json({ ...REPORT, published_version: 2 });
        if (path.endsWith("/list-metrics")) return json({ metrics: [CAC, MRR] });
        if (path.endsWith("/list-records")) return json({ records: [] });
        if (path.endsWith("/list-connections")) return json({ connections: [CONN] });
        if (path.endsWith("/list-financial-report-shares")) return json({ shares: [] });
        return json({});
      })
    );
  }

  it("el dueño ve un único bloque con el modo Con datos actualizados por defecto y un solo botón de publicar", async () => {
    mockMember({});
    renderPage();
    expect(await screen.findByText("Enviar al fondo")).toBeInTheDocument();
    expect(await screen.findByRole("radio", { name: /Con datos actualizados/ })).toBeChecked();
    expect(screen.getAllByRole("button", { name: /Publicar versión/ })).toHaveLength(1);
    expect(screen.queryByText("Compartir con")).not.toBeInTheDocument();
  });

  it("un miembro sin permiso publish no ve el envío y lee a quién pedírselo", async () => {
    auth.is_owner = false;
    mockMember({ member_permissions: { publish: false } });
    renderPage();
    expect(await screen.findByTestId("send-blocked")).toHaveTextContent("Pídele a quien administra tu startup que lo envíe");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar versión/ })).not.toBeInTheDocument();
  });

  it("member_permissions ausente cuenta como sin permiso", async () => {
    auth.is_owner = false;
    mockMember({});
    renderPage();
    expect(await screen.findByTestId("send-blocked")).toBeInTheDocument();
  });

  it("un miembro con publish ve el bloque de envío", async () => {
    auth.is_owner = false;
    mockMember({ member_permissions: { publish: true } });
    renderPage();
    expect(await screen.findByRole("switch", { name: "Compartir con Fondo Norte" })).toBeInTheDocument();
    expect(screen.queryByTestId("send-blocked")).not.toBeInTheDocument();
  });

  it("un 403 al compartir muestra un mensaje claro, no un fallo genérico", async () => {
    const { toast } = await import("sonner");
    const err = vi.spyOn(toast, "error");
    auth.is_owner = false;
    mockMember({ member_permissions: { publish: true } }, (p) => (p.endsWith("/share-financial-report") ? json({ error: "No autorizado" }, 403) : null));
    renderPage();
    fireEvent.click(await screen.findByRole("switch", { name: "Compartir con Fondo Norte" }));
    await waitFor(() => expect(err).toHaveBeenCalledWith(expect.stringContaining("Pídele a quien administra tu startup")));
  });
});

describe("ReportEditor: el mes por defecto es el último mes cerrado (FND-19)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 17));
  });
  afterEach(() => vi.useRealTimers());

  it("un reporte sin período guardado ni ?period= se previsualiza en el mes anterior al actual", async () => {
    mockFetch({ report: () => json({ ...REPORT, period: null }) });
    renderPage("/reporting/r1?mode=preview");
    const trigger = await screen.findByRole("combobox", { name: "Seleccionar período" });
    expect(trigger).toHaveTextContent("Nov 2026");
  });

  it("el período guardado del reporte no cambia", async () => {
    mockFetch();
    renderPage("/reporting/r1?mode=preview");
    const trigger = await screen.findByRole("combobox", { name: "Seleccionar período" });
    await waitFor(() => expect(trigger).toHaveTextContent("Oct 2026"));
  });
});

describe("ReportEditor: edición sin guardar y versión (AUD-532, 533, 534, 554)", () => {
  const updates: Record<string, unknown>[] = [];
  let reportCalls = 0;
  let recordsCalls = 0;

  function mockEditFetch(report: Record<string, unknown>, afterUpdate?: Record<string, unknown>) {
    updates.length = 0;
    reportCalls = 0;
    recordsCalls = 0;
    let current = report;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = String(url).split("?")[0];
        if (path.endsWith("/get-financial-report")) {
          reportCalls += 1;
          return json(current);
        }
        if (path.endsWith("/update-financial-report")) {
          const body = JSON.parse(String(init?.body));
          updates.push(body);
          // Como el servidor real: un guardado con una versión vieja es un 409.
          if (body.expected_updated_at !== undefined && body.expected_updated_at !== current.updated_at) return json({ error: "x" }, 409);
          if (afterUpdate) current = { ...current, ...afterUpdate };
          return json({ report_id: "r1" });
        }
        if (path.endsWith("/list-metrics")) return json({ metrics: [CAC, MRR] });
        if (path.endsWith("/list-records")) {
          recordsCalls += 1;
          return json({ records: [] });
        }
        if (path.endsWith("/list-connections")) return json({ connections: [] });
        if (path.endsWith("/list-financial-report-shares")) return json({ shares: [] });
        return json({});
      })
    );
  }

  function GoTo({ to }: { to: string }) {
    const navigate = useNavigate();
    return <button onClick={() => navigate(to, { replace: true })}>Ir a {to}</button>;
  }
  function renderWithGo(to: string) {
    return render(
      <MemoryRouter initialEntries={["/reporting/r1"]}>
        <Routes>
          <Route path="/reporting/:reportId" element={<ReportEditor />} />
          <Route path="*" element={null} />
        </Routes>
        <GoTo to={to} />
        <Where />
      </MemoryRouter>
    );
  }

  it("AUD-532: fijar el período y luego guardar el contenido no da un falso 409", async () => {
    mockEditFetch({ ...REPORT, period: null }, { period: "2026-09", updated_at: "2026-10-30T10:05:00Z" });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Fijar / }));
    await waitFor(() => expect(updates).toHaveLength(1));
    await waitFor(() => expect(reportCalls).toBeGreaterThan(1));
    fireEvent.change(await screen.findByLabelText("Nombre del reporte"), { target: { value: "Otro nombre" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await waitFor(() => expect(updates).toHaveLength(2));
    expect(updates[1].expected_updated_at).toBe("2026-10-30T10:05:00Z");
    await waitFor(() => expect(screen.queryByText(/Otra persona cambió este reporte/)).toBeNull());
  });

  it("AUD-532: fijar el período no descarta lo que se escribió sin guardar", async () => {
    mockEditFetch({ ...REPORT, period: null }, { period: "2026-09", updated_at: "2026-10-30T10:05:00Z" });
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre del reporte"), { target: { value: "Borrador mío" } });
    fireEvent.click(screen.getByRole("button", { name: /^Fijar / }));
    await waitFor(() => expect(reportCalls).toBeGreaterThan(1));
    expect(screen.getByLabelText("Nombre del reporte")).toHaveValue("Borrador mío");
  });

  it("AUD-533: cambiar el mes conserva lo escrito sin guardar y vuelve a pedir solo los valores", async () => {
    mockEditFetch(REPORT);
    renderWithGo("/reporting/r1?period=2026-08");
    fireEvent.change(await screen.findByLabelText("Nombre del reporte"), { target: { value: "Sin guardar" } });
    const before = recordsCalls;
    fireEvent.click(screen.getByRole("button", { name: /^Ir a / }));
    await waitFor(() => expect(recordsCalls).toBeGreaterThan(before));
    expect(screen.getByLabelText("Nombre del reporte")).toHaveValue("Sin guardar");
  });

  it("AUD-534: salir por un enlace de la app con cambios pide confirmación y no navega hasta confirmar", async () => {
    mockEditFetch(REPORT);
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre del reporte"), { target: { value: "Cambio" } });
    fireEvent.click(screen.getByRole("link", { name: "Reporting" }));
    expect(await screen.findByText("¿Salir sin guardar?")).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/reporting/r1");
    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(screen.getByTestId("where").textContent).toBe("/reporting/r1");
    fireEvent.click(screen.getByRole("link", { name: "Reporting" }));
    fireEvent.click(await screen.findByRole("button", { name: "Salir sin guardar" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/reporting"));
  });

  it("AUD-534: sin cambios el enlace navega directo, sin diálogo", async () => {
    mockEditFetch(REPORT);
    renderPage();
    await screen.findByLabelText("Nombre del reporte");
    fireEvent.click(screen.getByRole("link", { name: "Reporting" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/reporting"));
    expect(screen.queryByText("¿Salir sin guardar?")).toBeNull();
  });

  it("AUD-554: el diálogo de eliminar sección nombra el botón real, Guardar borrador", async () => {
    mockEditFetch(REPORT);
    renderPage();
    await screen.findByLabelText("Nombre del reporte");
    fireEvent.keyDown(screen.getByRole("button", { name: /Opciones de la sección 1/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Eliminar sección/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Guardar borrador");
    expect(screen.getByRole("button", { name: "Guardar borrador", hidden: true })).toBeInTheDocument();
  });
});
