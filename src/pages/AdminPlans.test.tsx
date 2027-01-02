import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminCompanies from "@/pages/AdminCompanies";
import AdminFunds from "@/pages/AdminFunds";
import { FundPlanPanel } from "@/components/admin/FundPlanPanel";
import AdminConnections from "@/pages/AdminConnections";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" } }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let routes: (url: string, method: string, body: Record<string, unknown> | null) => Response | undefined;

const fundPlanData = (over: Record<string, unknown> = {}) => ({
  plan: "basic", connection_cap: 10, connected_count: 3, reserved_invites_count: 2, occupied: 5, available: 5, plan_valid_until: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  routes = () => undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url, method, body });
    const custom = routes(url, method, body);
    if (custom) return custom;
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true, created_at: null, is_demo: false }] });
    if (url.includes("list-funds"))
      return json({ funds: [
        { fund_id: "f1", name: "Fondo Norte", is_active: true, is_demo: false, created_at: null, portfolio: [] },
        { fund_id: "f2", name: "Fondo Sin Plan", is_active: true, is_demo: false, created_at: null, portfolio: [] },
        { fund_id: "f3", name: "Fondo Cero", is_active: true, is_demo: false, created_at: null, portfolio: [] },
      ] });
    if (url.includes("manage-plans") && url.includes("entity=funds"))
      return json({ funds: [
        { fund_id: "f1", name: "Fondo Norte", is_active: true, missing_plan: false, fund_plan: fundPlanData() },
        { fund_id: "f2", name: "Fondo Sin Plan", is_active: true, missing_plan: true, fund_plan: null },
        { fund_id: "f3", name: "Fondo Cero", is_active: true, missing_plan: false, fund_plan: fundPlanData({ connection_cap: 0, connected_count: 0, reserved_invites_count: 0, occupied: 0, available: 0 }) },
      ], next_cursor: null });
    if (url.includes("list-users")) return json({ users: [] });
    if (url.includes("list-all-connections"))
      return json({ connections: [{ connection_id: "k1", status: "pending", company_id: "c1", company_name: "Acme", fund_id: "f1", fund_name: "Fondo Norte", created_at: new Date().toISOString() }] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

function choose(triggerName: RegExp | string, optionName: RegExp | string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: triggerName }), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: optionName }));
}
const posts = (path: string) => calls.filter((c) => c.method === "POST" && c.url.includes(path));

describe("AdminCompanies: alta con elección de plan", () => {
  const openCreate = async () => {
    wrap(<AdminCompanies />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Nueva startup/ }))[0]);
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Nueva SA" } });
  };

  it("Basic es el plan por defecto y se crea sin enviar ningún campo de plan", async () => {
    await openCreate();
    expect(screen.getByRole("combobox", { name: "Plan inicial" })).toHaveTextContent("Basic");
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(posts("manage-companies")).toHaveLength(1));
    expect(posts("manage-companies")[0].body).toEqual({ name: "Nueva SA" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Startup creada con plan Basic"));
  });

  it("la ayuda del plan cambia con la elección: Premium dice qué datos pide", async () => {
    await openCreate();
    expect(screen.getByText("Basic es el plan por defecto y no pide más datos.")).toBeInTheDocument();
    choose("Plan inicial", "Premium");
    expect(screen.getByText("Premium pide el pagador, la vigencia y el motivo del plan.")).toBeInTheDocument();
    expect(screen.queryByText(/no pide más datos/)).not.toBeInTheDocument();
  });

  it("Premium exige pagador, vigencia y motivo antes de enviar", async () => {
    await openCreate();
    choose("Plan inicial", "Premium");
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    expect(await screen.findByText(/Premium necesita un pagador/)).toBeInTheDocument();
    expect(screen.getByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(posts("manage-companies")).toHaveLength(0);
  });

  it("Premium con acceso liberado manda el objeto plan completo", async () => {
    await openCreate();
    choose("Plan inicial", "Premium");
    choose("Quién paga", "Acceso liberado");
    choose("Vigencia", "Hasta una fecha");
    fireEvent.change(screen.getByLabelText(/Vigente hasta/), { target: { value: "2031-01-31" } });
    fireEvent.change(screen.getByLabelText(/Fecha de revisión/), { target: { value: "2030-12-01" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Piloto acordado con el fundador" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(posts("manage-companies")).toHaveLength(1));
    expect(posts("manage-companies")[0].body).toEqual({
      name: "Nueva SA",
      plan: { plan: "premium", payer_type: "granted", reason: "Piloto acordado con el fundador", valid_until: "2031-01-31", review_at: "2030-12-01" },
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Startup creada con plan Premium"));
  });

  it("si el servidor rechaza el plan no declara éxito y avisa que no se creó la startup", async () => {
    routes = (url, method) => (url.includes("manage-companies") && method === "POST" ? json({ error: "Premium requiere un pagador", code: "validation_error" }, 400) : undefined);
    await openCreate();
    choose("Plan inicial", "Premium");
    choose("Quién paga", "La startup");
    choose("Vigencia", "Sin vencimiento");
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Alta manual acordada" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos crear la startup.");
    expect(alert).toHaveTextContent("No se creó ninguna startup.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("el texto de Eliminar dice lo que pasa de verdad: baja lógica, reactivable, vínculo de usuarios perdido", async () => {
    wrap(<AdminCompanies />);
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Eliminar/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Se desactiva ahora y se borra definitivamente en 30 días.");
    expect(dialog).toHaveTextContent("la puedes reactivar");
    expect(dialog).not.toHaveTextContent("no se puede deshacer");
  });

  it("los interruptores de la ficha tienen nombre accesible", async () => {
    wrap(<AdminCompanies />);
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    expect(await screen.findByRole("switch", { name: "Startup activa" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Cuenta demo" })).toBeInTheDocument();
  });
});

describe("AdminFunds: plan, tope y cupos", () => {
  it("lista plan, 'X de N', invitaciones reservadas, y distingue 'sin definir' de 0", async () => {
    wrap(<AdminFunds />);
    expect(await screen.findByText("Basic · 3 de 10")).toBeInTheDocument();
    expect(screen.getByText("2 reservadas por invitaciones")).toBeInTheDocument();
    expect(screen.getByText("Sin plan ni tope cargado")).toBeInTheDocument();
    expect(screen.getByText("Basic · 0 de 0")).toBeInTheDocument();
  });

  it("alta de fondo con tope manda connection_cap, plan, vigencia y motivo", async () => {
    wrap(<AdminFunds />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Nuevo fondo/ }))[0]);
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Fondo Nuevo" } });
    fireEvent.change(screen.getByLabelText(/Tope de startups/), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Tope inicial acordado" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(posts("manage-funds")).toHaveLength(1));
    expect(posts("manage-funds")[0].body).toEqual({ action: "create_fund", name: "Fondo Nuevo", connection_cap: 0, plan: "basic", reason: "Tope inicial acordado" });
  });

  it("alta de fondo con el tope vacío no manda connection_cap ni plan (el vacío no se convierte en 0)", async () => {
    wrap(<AdminFunds />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Nuevo fondo/ }))[0]);
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Fondo Nuevo" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(posts("manage-funds")).toHaveLength(1));
    expect(posts("manage-funds")[0].body).toEqual({ action: "create_fund", name: "Fondo Nuevo" });
  });

  it("con tope cargado el motivo es obligatorio", async () => {
    wrap(<AdminFunds />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Nuevo fondo/ }))[0]);
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Fondo Nuevo" } });
    fireEvent.change(screen.getByLabelText(/Tope de startups/), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    const err = await screen.findByText("El motivo es obligatorio al cargar tope o plan.");
    expect(err).toHaveAttribute("role", "alert");
    const reason = screen.getByLabelText(/Motivo/);
    expect(reason).toHaveFocus();
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(reason).toHaveAttribute("aria-describedby", err.id);
    expect(posts("manage-funds")).toHaveLength(0);
  });

  it("ADM-24: 'Plan y cobertura' es un enlace a la ficha del fondo, sin diálogo en la lista", async () => {
    wrap(<AdminFunds />);
    expect(await screen.findByRole("link", { name: "Plan y cobertura Premium de Fondo Norte" })).toHaveAttribute("href", "/admin/funds/f1?block=plan");
    expect(screen.queryByRole("button", { name: /Plan y cobertura/ })).not.toBeInTheDocument();
  });

  it("ADM-20: la lista de fondos no muestra 'seat' y el enlace por fila dice lo mismo que su nombre accesible", async () => {
    const { container } = wrap(<AdminFunds />);
    const link = await screen.findByRole("link", { name: "Plan y cobertura Premium de Fondo Norte" });
    expect(link).toHaveTextContent("Plan y cobertura Premium");
    expect(screen.getByRole("columnheader", { name: "Plan y conexiones" })).toBeInTheDocument();
    expect(container.textContent ?? "").not.toMatch(/seat/i);
    container.querySelectorAll("[aria-label]").forEach((el) => expect(el.getAttribute("aria-label")).not.toMatch(/seat/i));
  });

  it("el panel del fondo guarda con set_fund_plan, sin contadores, y explica lugares y seats", async () => {
    routes = (url, method) => (method === "POST" && url.includes("manage-plans") ? json({ fund_id: "f1", fund_plan: fundPlanData({ connection_cap: 12 }), created: false }) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: /Editar tope y vigencia/ }));
    expect(screen.getByText(/Lugares: cuántas startups puede conectar el fondo/)).toBeInTheDocument();
    expect(screen.getByText("Lugares libres para conectar")).toBeInTheDocument();
    expect(screen.getByText("Ninguno cargado")).toBeInTheDocument();
    const cap = await screen.findByLabelText(/Tope de startups conectadas/);
    fireEvent.change(cap, { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Ampliación acordada" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts("manage-plans")).toHaveLength(1));
    expect(posts("manage-plans")[0].body).toEqual({ action: "set_fund_plan", fund_id: "f1", connection_cap: 12, reason: "Ampliación acordada" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Plan del fondo guardado."));
  });

  it("conectar sin cupo: muestra la causa y ofrece 'Conectar igual' con motivo (override_cap)", async () => {
    let attempts = 0;
    routes = (url, method, body) => {
      if (method === "POST" && url.includes("request-connection")) {
        attempts += 1;
        return body?.override_cap ? json({ connection_id: "k9" }, 201) : json({ error: "x", code: "connection_limit_reached", detail: "cap_reached" }, 409);
      }
      return undefined;
    };
    wrap(<AdminFunds />);
    const row = (await screen.findByText("Fondo Norte")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /^Editar/ }));
    choose("Startup para conectar", "Acme");
    fireEvent.click(screen.getByRole("button", { name: /^Conectar$/ }));
    const dialog = await screen.findByRole("dialog", { name: "Conectar igual" });
    expect(dialog).toHaveTextContent("El fondo alcanzó su tope de startups conectadas.");
    expect(toast.success).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Conectar igual" }));
    expect(await within(dialog).findByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(attempts).toBe(1);
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Excepción acordada con el fondo" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Conectar igual" }));
    await waitFor(() => expect(attempts).toBe(2));
    const second = posts("request-connection")[1].body!;
    expect(second).toMatchObject({ company_id: "c1", fund_id: "f1", override_cap: true, reason: "Excepción acordada con el fondo" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Startup conectada por encima del tope"));
  });

  it("plan vencido: el admin ve la causa y no se ofrece sobrescribir", async () => {
    routes = (url, method) => (method === "POST" && url.includes("request-connection") ? json({ error: "x", code: "plan_expired" }, 403) : undefined);
    wrap(<AdminFunds />);
    const row = (await screen.findByText("Fondo Norte")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /^Editar/ }));
    choose("Startup para conectar", "Acme");
    fireEvent.click(screen.getByRole("button", { name: /^Conectar$/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El plan del fondo está vencido: no puede conectar nuevas startups hasta renovarlo."));
    expect(screen.queryByRole("dialog", { name: "Conectar igual" })).not.toBeInTheDocument();
  });

  it("503 es un error reintentable, sin sobrescribir", async () => {
    routes = (url, method) => (method === "POST" && url.includes("request-connection") ? json({ error: "x", code: "temporarily_unavailable" }, 503) : undefined);
    wrap(<AdminFunds />);
    const row = (await screen.findByText("Fondo Norte")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /^Editar/ }));
    choose("Startup para conectar", "Acme");
    fireEvent.click(screen.getByRole("button", { name: /^Conectar$/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El servicio no está disponible por un momento. Prueba de nuevo en unos segundos."));
  });

  it("el texto de Eliminar dice que el fondo queda inactivo y se puede reactivar", async () => {
    wrap(<AdminFunds />);
    const row = (await screen.findByText("Fondo Norte")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /^Editar/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Eliminar/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Se desactiva ahora y se borra definitivamente en 30 días.");
    expect(dialog).not.toHaveTextContent("no se puede deshacer");
  });
});

describe("AdminConnections: aprobar sin cupo", () => {
  it("el 409 abre 'Conectar igual' y el segundo pedido lleva override_cap y reason", async () => {
    routes = (url, method, body) => {
      if (method === "POST" && url.includes("decide-connection"))
        return body?.override_cap ? json({ status: "connected" }) : json({ error: "x", code: "connection_limit_reached", detail: "fund_plan_missing" }, 409);
      return undefined;
    };
    wrap(<AdminConnections />);
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    const dialog = await screen.findByRole("dialog", { name: "Conectar igual" });
    expect(dialog).toHaveTextContent("El fondo no tiene plan ni tope cargado.");
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Fondo en alta, tope en trámite" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Conectar igual" }));
    await waitFor(() => expect(posts("decide-connection")).toHaveLength(2));
    expect(posts("decide-connection")[1].body).toEqual({ connection_id: "k1", decision: "approve", override_cap: true, reason: "Fondo en alta, tope en trámite" });
  });
});
