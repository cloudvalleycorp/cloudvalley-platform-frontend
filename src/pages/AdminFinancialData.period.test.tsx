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

  it("el período es el selector del catálogo (no un input month nativo) con 36 meses y el en curso rotulado", async () => {
    const { container } = renderPage();
    const trigger = await screen.findByRole("combobox", { name: "Seleccionar período" });
    expect(container.querySelector('input[type="month"]')).toBeNull();
    expect(trigger).toHaveTextContent("Nov 2026");
    expect(trigger.className).toContain("w-field-lg");
    expect(trigger.className).toContain("max-w-full");
    fireEvent.click(trigger);
    const opts = await screen.findAllByRole("option");
    expect(opts).toHaveLength(36);
    expect(opts[0]).toHaveTextContent("Dic 2026 (en curso)");
    expect(opts[35]).toHaveTextContent("Ene 2024");
  });

  it("elegir otro mes pide ese período al servidor", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("combobox", { name: "Seleccionar período" }));
    fireEvent.click(await screen.findByRole("option", { name: /^Mar 2025$/ }));
    await waitFor(() => expect(statusUrls.some((u) => u.includes("period=2025-03"))).toBe(true));
    expect(await screen.findByText("Datos de marzo 2025")).toBeInTheDocument();
  });

  it("un ?periodo= inválido vuelve al último mes cerrado", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/admin/financial-data?periodo=basura"]}>
          <AdminFinancialData />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(await screen.findByText("Datos de noviembre 2026")).toBeInTheDocument();
    expect(statusUrls.every((u) => !u.includes("basura"))).toBe(true);
  });

  it("un ?periodo= futuro vuelve al último mes cerrado y no se pide al servidor", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/admin/financial-data?periodo=2030-01"]}>
          <AdminFinancialData />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(await screen.findByText("Datos de noviembre 2026")).toBeInTheDocument();
    expect(statusUrls.every((u) => !u.includes("2030"))).toBe(true);
    expect(screen.getByRole("combobox", { name: "Seleccionar período" })).toHaveTextContent("Nov 2026");
  });

  it("la ayuda queda referenciada por aria-describedby del selector", async () => {
    renderPage();
    const trigger = await screen.findByRole("combobox", { name: "Seleccionar período" });
    const help = screen.getByText("Por defecto, el último mes cerrado.");
    expect(trigger.getAttribute("aria-describedby")).toBe(help.id);
    expect(help.className).toContain("text-text-secondary");
  });

  it("la etiqueta Período está asociada al selector y la ayuda no desplaza a Startup", async () => {
    renderPage();
    expect(await screen.findByLabelText("Período")).toBe(screen.getByRole("combobox", { name: "Seleccionar período" }));
    expect(screen.getByLabelText("Período").closest("div.flex-wrap")?.className).toContain("items-start");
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
