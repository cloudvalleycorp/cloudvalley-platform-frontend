import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminStartup from "@/pages/AdminStartup";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" } }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let reportStatus: () => Response;
const statusUrls: string[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 2, 12, 0, 0));
  statusUrls.length = 0;
  reportStatus = () => json({ statuses: [] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("get-company-profile")) return json({ name: "Alfa", stage: "seed" });
    if (url.includes("list-report-status")) {
      statusUrls.push(url);
      return reportStatus();
    }
    if (url.includes("manage-plans")) return json({ companies: [], funds: [], next_cursor: null });
    return json({ connections: [], users: [] });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/startup/c1"]}>
        <Routes>
          <Route path="/admin/startup/:id" element={<AdminStartup />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const FOOT = "Solo mira los datos cargados. No dice si la startup compartió su Reporte ni si cumple lo que pide su fondo.";

describe("AdminStartup: Salud de la cuenta", () => {
  it("pide el estado sin period y muestra el último mes con datos y desde cuándo no hay", async () => {
    reportStatus = () =>
      json({
        statuses: [
          { company_id: "c1", period: "2026-08", status: "reportado", last_import_log_id: null },
          { company_id: "c1", period: "2026-09", status: "reportado", last_import_log_id: null },
          { company_id: "c1", period: "2026-12", status: "pendiente", last_import_log_id: null },
        ],
      });
    renderPage();
    expect(await screen.findByText("Último mes con datos: septiembre 2026")).toBeInTheDocument();
    expect(screen.getByText("Sin datos desde octubre 2026.")).toBeInTheDocument();
    expect(statusUrls[0]).toContain("company_id=c1");
    expect(statusUrls[0]).not.toContain("period=");
    expect(screen.getByText(FOOT)).toBeInTheDocument();
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
  });

  it("si el último mes con datos es el último mes cerrado no muestra 'Sin datos desde'", async () => {
    reportStatus = () => json({ statuses: [{ company_id: "c1", period: "2026-11", status: "reportado", last_import_log_id: null }] });
    renderPage();
    expect(await screen.findByText("Último mes con datos: noviembre 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Sin datos desde/)).not.toBeInTheDocument();
  });

  it("startup sin datos: lo dice y manda a Fuentes de datos, sin inventar un mes", async () => {
    renderPage();
    expect(await screen.findByText("Todavía no cargó datos. Los carga la startup desde Fuentes de datos.")).toBeInTheDocument();
    expect(screen.queryByText(/Sin datos desde/)).not.toBeInTheDocument();
  });

  it("con errores: badge, mes con errores y enlace al historial; no afirma 'Último mes con datos'", async () => {
    reportStatus = () =>
      json({ statuses: [{ company_id: "c1", period: "2026-10", status: "con_errores", last_import_log_id: "l1" }] });
    renderPage();
    expect(await screen.findAllByText("Con errores")).not.toHaveLength(0);
    expect(await screen.findByText(/tiene errores de importación/)).toBeInTheDocument();
    expect(screen.getByText(/octubre 2026 tiene errores de importación\./)).toBeInTheDocument();
    expect(screen.queryByText(/Último mes con datos/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver el historial" })).toHaveAttribute("href", "/admin/financial-data?empresa=c1&periodo=2026-10");
  });

  it("si el endpoint falla muestra el error con Reintentar y no inventa un estado", async () => {
    reportStatus = () => json({}, 500);
    renderPage();
    const message = (await screen.findByText("No pudimos revisar sus datos.")).closest('[role="alert"]') as HTMLElement;
    expect(message).not.toBeNull();
    expect(screen.queryByText(/Todavía no cargó datos/)).not.toBeInTheDocument();
    reportStatus = () => json({ statuses: [{ company_id: "c1", period: "2026-11", status: "reportado", last_import_log_id: null }] });
    // El panel de plan tiene su propio "Reintentar": se acota al aviso de Salud de la cuenta.
    fireEvent.click(within(message).getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Último mes con datos: noviembre 2026")).toBeInTheDocument();
    await waitFor(() => expect(statusUrls.length).toBe(2));
  });
});
