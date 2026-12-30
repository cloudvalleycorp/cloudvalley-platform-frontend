import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FirstUseGuide } from "@/components/dashboard/FirstUseGuide";
import { useFirstUseGuideHidden } from "@/hooks/useFirstUseGuideHidden";

type Resp = { status?: number; body?: unknown } | "network";
let responses: Record<string, Resp>;
let calls: string[];

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const path = url.split("?")[0].split("/").pop() as string;
      calls.push(path);
      const r = responses[path];
      if (r === "network") throw new TypeError("Failed to fetch");
      const status = r?.status ?? 200;
      return new Response(JSON.stringify(r?.body ?? {}), { status, headers: { "Content-Type": "application/json" } });
    })
  );
}

const withValue = { records: [{ period: "2026-09", mrr: 1200, burn: null }], record_ids: { "2026-09": { mrr: "r1" } } };
const noValue = { records: [{ period: "2026-09", mrr: null }], record_ids: {} };

function renderGuide(props: { isOwner?: boolean } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<FirstUseGuide companyId="c1" isOwner={props.isOwner ?? true} />} />
          <Route path="/login" element={<div>pantalla de login</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  calls = [];
  responses = {
    "list-records": { body: noValue },
    "list-financial-reports": { body: { reports: [] } },
    "list-financial-report-shares": { body: { shares: [] } },
    "list-connections": { body: { connections: [] } },
  };
  mockFetch();
});
afterEach(() => vi.unstubAllGlobals());

const step = (name: RegExp) => screen.getByRole("listitem", { name });

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

describe("FirstUseGuide", () => {
  it("startup nueva: los tres pasos pendientes y sin fondo conectado el tercero lleva a Conexiones", async () => {
    renderGuide();
    expect(await screen.findByRole("link", { name: "Carga tus primeras métricas" })).toHaveAttribute("href", "/metrics?tab=explorer");
    expect(screen.getByRole("link", { name: "Arma tu primer reporte" })).toHaveAttribute("href", "/reporting");
    expect(screen.getByRole("link", { name: "Conéctate a un fondo" })).toHaveAttribute("href", "/conexiones");
    expect(screen.getAllByText("Pendiente")).toHaveLength(3);
    expect(screen.queryByText("Hecho")).not.toBeInTheDocument();
  });

  it("marca hecho solo el paso con dato real", async () => {
    responses["list-records"] = { body: withValue };
    renderGuide();
    await screen.findByRole("link", { name: "Arma tu primer reporte" });
    expect(step(/Carga tus primeras métricas/)).toHaveTextContent("Hecho");
    expect(step(/Arma tu primer reporte/)).toHaveTextContent("Pendiente");
    expect(step(/Conéctate a un fondo/)).toHaveTextContent("Pendiente");
  });

  it("un valor nulo o una lista vacía de reportes no cuentan como hecho", async () => {
    renderGuide();
    await screen.findByRole("link", { name: "Arma tu primer reporte" });
    expect(step(/Carga tus primeras métricas/)).toHaveTextContent("Pendiente");
    expect(step(/Arma tu primer reporte/)).toHaveTextContent("Pendiente");
  });

  it("con fondo conectado y sin compartir, el tercer paso lleva a Reporting", async () => {
    responses["list-records"] = { body: withValue };
    responses["list-financial-reports"] = { body: { reports: [{ report_id: "r1", name: "Q3" }] } };
    responses["list-connections"] = { body: { connections: [{ status: "connected" }] } };
    renderGuide();
    expect(await screen.findByRole("link", { name: "Compártelo con tu fondo" })).toHaveAttribute("href", "/reporting");
    expect(step(/Arma tu primer reporte/)).toHaveTextContent("Hecho");
  });

  it("una conexión pendiente no cuenta como fondo conectado", async () => {
    responses["list-connections"] = { body: { connections: [{ status: "pending" }] } };
    renderGuide();
    expect(await screen.findByRole("link", { name: "Conéctate a un fondo" })).toBeInTheDocument();
  });

  it("con los tres pasos hechos no se muestra", async () => {
    responses["list-records"] = { body: withValue };
    responses["list-financial-reports"] = { body: { reports: [{ report_id: "r1" }] } };
    responses["list-financial-report-shares"] = { body: { shares: [{ report_id: "r1", connection_id: "k1" }] } };
    const { container } = renderGuide();
    await waitFor(() => expect(calls).toContain("list-financial-report-shares"));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("un miembro no dueño ve los pasos de cargar y armar, no el de compartir, y no pide shares", async () => {
    renderGuide({ isOwner: false });
    await screen.findByRole("link", { name: "Arma tu primer reporte" });
    expect(screen.getByRole("link", { name: "Carga tus primeras métricas" })).toBeInTheDocument();
    expect(screen.queryByText(/fondo/i)).not.toBeInTheDocument();
    expect(calls).not.toContain("list-financial-report-shares");
    expect(calls).not.toContain("list-connections");
  });

  it("un miembro no dueño con los dos pasos hechos no ve la guía", async () => {
    responses["list-records"] = { body: withValue };
    responses["list-financial-reports"] = { body: { reports: [{ report_id: "r1" }] } };
    const { container } = renderGuide({ isOwner: false });
    await waitFor(() => expect(calls).toContain("list-financial-reports"));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("mientras carga muestra un esqueleto y no pasos pendientes", () => {
    renderGuide();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
  });

  it("si falla una carga muestra el aviso con Reintentar y ningún paso pendiente", async () => {
    responses["list-financial-reports"] = { status: 500 };
    renderGuide();
    // el hook reintenta una vez ante 5xx o red (retryUnlessClientError), por eso el timeout más largo
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("No pudimos cargar la guía de primeros pasos");
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
    responses["list-financial-reports"] = { body: { reports: [] } };
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("link", { name: "Arma tu primer reporte" })).toBeInTheDocument();
  });

  it("un fallo de red también es un error, no un paso pendiente", async () => {
    responses["list-records"] = "network";
    renderGuide();
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
  });

  it("un 403 se dice como falta de permiso", async () => {
    responses["list-records"] = { status: 403 };
    renderGuide();
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu usuario no tiene permiso");
  });

  it("un 401 va a login", async () => {
    const loc = stubLocation("/dashboard");
    try {
      responses["list-records"] = { status: 401 };
      renderGuide();
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith("/login?next=%2Fdashboard"));
      expect(loc.assign).toHaveBeenCalledTimes(1);
    } finally { loc.restore(); }
  });

  it("se puede ocultar y la preferencia queda guardada", async () => {
    responses["list-records"] = { body: withValue }; // sin datos cargados la guía no se puede ocultar
    const { unmount } = renderGuide();
    await screen.findByRole("link", { name: "Arma tu primer reporte" });
    fireEvent.click(screen.getByRole("button", { name: "Ocultar guía" }));
    expect(screen.queryByRole("link", { name: "Arma tu primer reporte" })).not.toBeInTheDocument();
    unmount();
    calls = [];
    const { container } = renderGuide();
    expect(container).toBeEmptyDOMElement();
    expect(calls).toEqual([]);
  });

  it("al ocultarla avisa a quien depende de ella en la misma sesión (hook compartido)", async () => {
    responses["list-records"] = { body: withValue };
    function Probe() {
      const [hidden] = useFirstUseGuideHidden("c1");
      return <p>{hidden ? "oculta" : "visible"}</p>;
    }
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <Probe />
          <FirstUseGuide companyId="c1" isOwner />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByText("visible")).toBeInTheDocument();
    await screen.findByRole("link", { name: "Arma tu primer reporte" });
    fireEvent.click(screen.getByRole("button", { name: "Ocultar guía" }));
    expect(await screen.findByText("oculta")).toBeInTheDocument();
  });

  it("si localStorage no está disponible igual se oculta en esta sesión", async () => {
    responses["list-records"] = { body: withValue }; // sin datos cargados la guía no se puede ocultar
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    renderGuide();
    await screen.findByRole("link", { name: "Arma tu primer reporte" });
    fireEvent.click(screen.getByRole("button", { name: "Ocultar guía" }));
    expect(screen.queryByRole("link", { name: "Arma tu primer reporte" })).not.toBeInTheDocument();
    spy.mockRestore();
  });

  it("sin IA ni promesas de fuentes o planillas", async () => {
    renderGuide();
    await screen.findByRole("link", { name: "Arma tu primer reporte" });
    expect(document.body.textContent).not.toMatch(/\bIA\b|planilla|fuente|inteligencia|asistente/i);
  });
});
