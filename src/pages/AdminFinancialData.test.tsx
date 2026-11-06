import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFinancialData from "@/pages/AdminFinancialData";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

type Entry = { company_id: string; company_name: string; sources: string[]; manual_form_enabled: boolean; sheet_enabled: boolean };
const acme: Entry = { company_id: "c1", company_name: "Acme", sources: ["manual_form"], manual_form_enabled: true, sheet_enabled: false };

let listSources: () => Response;
let assign: (body: unknown) => Response;
let assignBodies: unknown[];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.clearAllMocks();
  assignBodies = [];
  listSources = () => json({ sources: [acme] });
  assign = () => json({ company_id: "c1", sources: [], changed: [] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-report-status")) return json({ statuses: [] });
    if (url.includes("list-sources")) return listSources();
    if (url.includes("assign-source")) {
      const body = JSON.parse(String(init?.body));
      assignBodies.push(body);
      return assign(body);
    }
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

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
const manualSwitch = () => screen.findByRole("switch", { name: /Carga manual \(incluida\)/ });
const sheetSwitch = () => screen.findByRole("switch", { name: /Planillas con IA \(premium\)/ });

describe("AdminFinancialData: el panel se lee como plan (M16)", () => {
  it("usa las etiquetas del plan y la ayuda de Plan Premium", async () => {
    renderPage();
    await manualSwitch();
    expect(screen.getByText(/Plan Premium/)).toBeInTheDocument();
    expect(screen.queryByText("Formulario manual")).not.toBeInTheDocument();
    expect(screen.queryByText("Google Sheets")).not.toBeInTheDocument();
  });

  it("el estado inicial sale de manual_form_enabled y sheet_enabled, no de sources", async () => {
    listSources = () => json({ sources: [{ ...acme, sources: [], manual_form_enabled: true, sheet_enabled: true }] });
    renderPage();
    expect(await manualSwitch()).toBeChecked();
    expect(await sheetSwitch()).toBeChecked();
  });

  it("una empresa pausada se ve apagada en la carga manual", async () => {
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false }] });
    renderPage();
    expect(await manualSwitch()).not.toBeChecked();
  });

  it("el interruptor de planillas manda solo set.sheet y no toca la carga manual", async () => {
    assign = () => json({ company_id: "c1", sources: ["manual_form", "sheet"], changed: [{ source: "sheet", previous_is_active: false, is_active: true }] });
    renderPage();
    fireEvent.click(await sheetSwitch());
    await waitFor(() => expect(assignBodies).toEqual([{ company_id: "c1", set: { sheet: true } }]));
    expect(assignBodies[0]).not.toHaveProperty("sources");
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.success.mock.calls[0][0]).toMatch(/Plan actualizado/);
  });

  it("el interruptor de la carga manual manda solo set.manual_form", async () => {
    assign = () => json({ company_id: "c1", sources: [], changed: [{ source: "manual_form", previous_is_active: true, is_active: false }] });
    renderPage();
    fireEvent.click(await manualSwitch());
    await waitFor(() => expect(assignBodies).toEqual([{ company_id: "c1", set: { manual_form: false } }]));
  });

  it("un error del servidor revierte el interruptor y lo explica, sin éxito", async () => {
    assign = () => json({ error: "boom" }, 500);
    renderPage();
    const sw = await sheetSwitch();
    fireEvent.click(sw);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(sw).not.toBeChecked();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un fallo de red revierte el interruptor", async () => {
    assign = () => {
      throw new Error("red");
    };
    renderPage();
    const sw = await sheetSwitch();
    fireEvent.click(sw);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(sw).not.toBeChecked();
  });

  it("si changed viene vacío no dice Plan actualizado", async () => {
    assign = () => json({ company_id: "c1", sources: ["manual_form"], changed: [] });
    renderPage();
    fireEvent.click(await sheetSwitch());
    await waitFor(() => expect(assignBodies).toHaveLength(1));
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("tras guardar vuelve a leer el estado del servidor", async () => {
    assign = () => json({ company_id: "c1", sources: ["manual_form", "sheet"], changed: [{ source: "sheet", previous_is_active: false, is_active: true }] });
    renderPage();
    const sw = await sheetSwitch();
    listSources = () => json({ sources: [{ ...acme, sheet_enabled: true }] });
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toBeChecked());
  });

  it("si list-sources falla muestra el error con Reintentar y no interruptores falsos", async () => {
    listSources = () => json({}, 500);
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    listSources = () => json({ sources: [acme] });
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect(await manualSwitch()).toBeChecked();
  });
});
