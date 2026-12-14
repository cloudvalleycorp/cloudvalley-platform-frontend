import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFinancialData from "@/pages/AdminFinancialData";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const statusUrls: string[] = [];
let statuses: { company_id: string; company_name: string; period: string; status: string; last_import_log_id: string | null }[];

let failStatuses = false;

beforeEach(() => {
  failStatuses = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 2, 12, 0, 0));
  statusUrls.length = 0;
  statuses = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-companies"))
      return json({
        companies: [
          { company_id: "a", name: "Alfa", is_active: true },
          { company_id: "b", name: "Beta", is_active: true },
          { company_id: "c", name: "Gamma", is_active: true },
          { company_id: "d", name: "Delta", is_active: true },
        ],
      });
    if (url.includes("list-report-status")) {
      statusUrls.push(url);
      return failStatuses ? json({}, 500) : json({ statuses });
    }
    if (url.includes("manage-plans")) return json({ companies: [], next_cursor: null });
    if (url.includes("list-sources")) return json({ sources: [] });
    return json({});
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminFinancialData />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("AdminFinancialData: período y rótulos", () => {
  it("el período por defecto es el último mes completo (reloj en 2026-12-02 pide 2026-11)", async () => {
    renderPage();
    await waitFor(() => expect(statusUrls.length).toBeGreaterThan(0));
    expect(statusUrls[0]).toContain("period=2026-11");
    expect(await screen.findByText("Datos de noviembre 2026")).toBeInTheDocument();
    expect(screen.getByText("Por defecto, el último mes cerrado.")).toBeInTheDocument();
  });

  it("el campo de mes tiene ancho suficiente (w-field-lg) y no pasa del contenedor en móvil", async () => {
    renderPage();
    const input = await screen.findByLabelText("Período");
    const box = input.closest("div.w-field-lg") as HTMLElement | null;
    expect(box).not.toBeNull();
    expect(box!.className).toContain("max-w-full");
  });

  it("los filtros se alinean arriba: la ayuda de Período no desplaza a Startup", async () => {
    renderPage();
    const input = await screen.findByLabelText("Período");
    expect(input.closest("div.flex-wrap")?.className).toContain("items-start");
  });

  it("si list-report-status falla avisa con Reintentar y la celda muestra Sin dato, nunca Sin cargar", async () => {
    failStatuses = true;
    renderPage();
    const alert = (await screen.findAllByRole("alert")).find((a) => a.textContent?.includes("los datos cargados de cada startup"))!;
    expect(alert).toBeTruthy();
    expect(screen.queryByText("Sin cargar")).not.toBeInTheDocument();
    failStatuses = false;
    statuses = [{ company_id: "a", company_name: "Alfa", period: "2026-11", status: "reportado", last_import_log_id: null }];
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Con datos")).toBeInTheDocument();
    expect(screen.queryByText(/No pudimos cargar los datos cargados/)).not.toBeInTheDocument();
  });

  it("la columna usa Con datos, Sin datos y Con errores, no Reportado ni Pendiente", async () => {
    statuses = [
      { company_id: "a", company_name: "Alfa", period: "2026-11", status: "reportado", last_import_log_id: null },
      { company_id: "b", company_name: "Beta", period: "2026-11", status: "pendiente", last_import_log_id: null },
      { company_id: "c", company_name: "Gamma", period: "2026-11", status: "con_errores", last_import_log_id: "l1" },
    ];
    renderPage();
    expect(await screen.findByText("Con datos")).toBeInTheDocument();
    // Beta (pendiente) y Delta (sin entrada) muestran el badge "Sin cargar".
    expect(screen.getAllByText("Sin cargar")).toHaveLength(2);
    expect(screen.getByText("Con errores")).toBeInTheDocument();
    expect(screen.queryByText("Reportado")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin datos")).not.toBeInTheDocument();
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
  });
});
