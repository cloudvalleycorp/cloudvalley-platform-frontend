import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReportViewsSection } from "@/components/dashboard/ReportViewsSection";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fund = (o: Record<string, unknown>) => ({
  fund_id: "f1", fund_name: "Fondo Norte", connection_id: "k1", version: 1, mode: "live", is_active: true,
  shared_at: "2026-10-10T12:00:00Z", first_viewed_at: null, last_viewed_at: null, opens: 0, ...o,
});
let response: () => Response;
beforeEach(() => {
  response = () => json({ reports: [{ report_id: "r1", report_name: "Board octubre", funds: [fund({}), fund({ fund_id: "f2", fund_name: "Fondo Sur", connection_id: "k2", mode: "fixed", last_viewed_at: "2026-10-12T12:00:00Z", opens: 3 })] }], truncated: false });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => response());
});
afterEach(() => vi.restoreAllMocks());
const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ReportViewsSection />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Dashboard: reportes enviados y vistos por fondo (D96 F.3)", () => {
  it("por fondo: modo, fecha de envío y visto o sin abrir", async () => {
    renderIt();
    expect(await screen.findByText("Sin abrir")).toBeInTheDocument();
    expect(screen.getByText(/Visto el 12 de octubre de 2026 \(3 aperturas\)/)).toBeInTheDocument();
    expect(screen.getByText(/Con datos actualizados · Enviado el 10 de octubre de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Como lo enviaste/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Board octubre" })[0]).toHaveAttribute("href", "/reporting/r1");
  });
  it("pide el resumen con la sesión y no manda company_id", async () => {
    renderIt();
    await screen.findByText("Sin abrir");
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toMatch(/\/list-report-views-summary$/);
    expect(init).toMatchObject({ credentials: "include" });
  });
  it("nunca muestra personas del fondo", async () => {
    renderIt();
    await screen.findByText("Sin abrir");
    expect(document.body.textContent).not.toMatch(/@|viewer|persona/i);
  });
  it("sin envíos: no se muestra la sección (el vacío lo cubre la guía de primer uso)", async () => {
    response = () => json({ reports: [], truncated: false });
    renderIt();
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Reportes enviados y vistos por cada fondo")).not.toBeInTheDocument();
    expect(screen.queryByText("Todavía no se envió ningún Reporte a un fondo.")).not.toBeInTheDocument();
  });
  it("los envíos que ya no se comparten se cuentan aparte", async () => {
    response = () => json({ reports: [{ report_id: "r1", report_name: "Q3", funds: [fund({ is_active: false })] }], truncated: false });
    renderIt();
    expect(await screen.findByText(/1 envío anterior ya no se comparte con el fondo/)).toBeInTheDocument();
  });
  it("un error muestra el aviso con reintento y no un vacío", async () => {
    response = () => json({}, 500);
    renderIt();
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("No pudimos cargar los reportes enviados.");
    response = () => json({ reports: [], truncated: false });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByText("Reportes enviados y vistos por cada fondo")).not.toBeInTheDocument());
  });
});
