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
let managePlans: (url: string) => Response;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.clearAllMocks();
  assignBodies = [];
  managePlans = () =>
    json({
      companies: [
        {
          company_id: "c1", name: "Acme", is_active: true, missing_plan: false,
          effective: { tier: "premium", state: "active", payer_type: "granted", payer_fund_id: null, valid_until: "2027-01-31" },
          sources: [{ source_id: "s1", plan: "premium", payer_type: "granted", payer_fund_id: null, valid_until: "2027-01-31", review_at: "2026-12-15", status: "active", reason: "Piloto acordado", created_by: "a", created_at: null }],
        },
      ],
      next_cursor: null,
    });
  listSources = () => json({ sources: [acme] });
  assign = () => json({ company_id: "c1", sources: [], changed: [] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-report-status")) return json({ statuses: [] });
    if (url.includes("manage-plans")) return managePlans(url);
    if (url.includes("list-funds")) return json({ funds: [] });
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

describe("AdminFinancialData: plan y datos", () => {
  it("el interruptor de planillas premium ya no existe: el plan se gestiona desde manage-plans", async () => {
    renderPage();
    await manualSwitch();
    expect(screen.queryByRole("switch", { name: /Planillas con IA/ })).not.toBeInTheDocument();
  });

  it("muestra el plan efectivo de cada startup, con vigencia y cantidad de planes", async () => {
    renderPage();
    expect(await screen.findByText("Premium, vigente")).toBeInTheDocument();
    expect(screen.getByText(/Hasta el 31 de enero de 2027 · 1 plan asignado/)).toBeInTheDocument();
  });

  it("si manage-plans falla avisa con Reintentar y no inventa un plan", async () => {
    managePlans = () => json({}, 403);
    renderPage();
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((a) => a.textContent?.includes("No pudimos cargar el plan efectivo de cada startup"))).toBe(true);
    expect(screen.queryByText("Premium, vigente")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin datos del plan")).not.toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("'Gestionar plan' abre los planes de esa startup con sus acciones", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Gestionar el plan de Acme" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("table", { name: "Planes de Acme" })).toBeInTheDocument();
    expect(within(dialog).getByText("Piloto acordado")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Suspender el plan Premium de Acme/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Agregar plan/ })).toBeInTheDocument();
  });

  it("el interruptor de la carga manual manda solo set.manual_form", async () => {
    assign = () => json({ company_id: "c1", sources: [], changed: [{ source: "manual_form", previous_is_active: true, is_active: false }] });
    renderPage();
    fireEvent.click(await manualSwitch());
    await waitFor(() => expect(assignBodies).toEqual([{ company_id: "c1", set: { manual_form: false } }]));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.success.mock.calls[0][0]).toMatch(/Plan actualizado/);
  });

  it("una startup pausada se ve apagada en la carga manual", async () => {
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false }] });
    renderPage();
    expect(await manualSwitch()).not.toBeChecked();
  });

  it("un error del servidor revierte el interruptor y lo explica, sin éxito", async () => {
    assign = () => json({ error: "boom" }, 500);
    renderPage();
    const sw = await manualSwitch();
    fireEvent.click(sw);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(sw).toBeChecked();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un fallo de red revierte el interruptor", async () => {
    assign = () => {
      throw new Error("red");
    };
    renderPage();
    const sw = await manualSwitch();
    fireEvent.click(sw);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(sw).toBeChecked();
  });

  it("si changed viene vacío no dice Plan actualizado", async () => {
    assign = () => json({ company_id: "c1", sources: ["manual_form"], changed: [] });
    renderPage();
    fireEvent.click(await manualSwitch());
    await waitFor(() => expect(assignBodies).toHaveLength(1));
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("si list-sources falla muestra el error con Reintentar y no interruptores falsos", async () => {
    listSources = () => json({}, 500);
    renderPage();
    const alerts = await screen.findAllByRole("alert");
    const alert = alerts.find((a) => a.textContent?.includes("el plan de cada startup"))!;
    expect(within(alert).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    listSources = () => json({ sources: [acme] });
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect(await manualSwitch()).toBeChecked();
  });
});
