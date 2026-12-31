import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminPlansPage from "@/pages/AdminPlansPage";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let funds: () => Response;
let signup: () => Response;
let links: () => Record<string, unknown>[];
let setting: (entity: string) => Response;
let post: (body: Record<string, unknown>) => Response;

const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const plan = (over: Record<string, unknown> = {}) => ({
  plan: "basic", connection_cap: 10, connected_count: 3, reserved_invites_count: 1, occupied: 4, available: 6, plan_valid_until: plusDays(200),
  ai_credits_monthly: null, invitations_enabled: true, invite_daily_max: null, seat_quota: 5, seats_assigned_count: 2, seats_free: 3, ...over,
});
const fundRow = (id: string, name: string, over: Record<string, unknown> = {}) => ({ fund_id: id, name, is_active: true, missing_plan: false, fund_plan: plan(over) });

const asAdmin = () => (auth.v = { user: { id: "a" }, loading: false, isAdmin: true, role: "admin" });
// D205: la página tiene 4 pestañas y getByRole no ve las inactivas: cada test abre la pestaña de su bloque (?block=<id>).
const renderPage = (bloque?: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[bloque ? `/admin/plans?block=${bloque}` : "/admin/plans"]}>
        <Routes>
          <Route path="/admin/plans" element={<AdminPlansPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const wrap = renderPage;
// Radix activa la pestaña con mousedown (botón principal), no con click.
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
const posts = () => calls.filter((c) => c.method === "POST");
const typeReason = (text: string) => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: text } });

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  asAdmin();
  funds = () => json({ funds: [fundRow("f1", "Fondo Norte"), fundRow("f2", "Fondo Vence", { plan_valid_until: plusDays(10) })], next_cursor: null });
  setting = (entity) => {
    if (entity === "seat_settings") return json({ seat_settings: { min_months: 3, configured: true } });
    if (entity === "pilot") return json({ pilot: { max_fund_connection_cap_total: 20, configured: true, current_total: 12 } });
    if (entity === "ai_global") return json({ ai_global: { enforce: false, monthly_cap_usd_cents: null, usd_per_credit_micro: null, configured: false, effective: false } });
    return json({});
  };
  post = () => json({ ok: true });
  signup = () =>
    json({
      signup: { startup: { open: false, daily_cap: 50, configured: false, registered_today: 3 }, fund: { open: true, daily_cap: 5, configured: true, registered_today: 1 } },
      turnstile: { site_key: "0x4AAA", verified: false, verified_at: null }, plan_link_redemptions_today: 0,
      new_funds: [{ fund_id: "f9", name: "Fondo Nuevo", signup_origin: "self", created_at: "2026-11-20T10:00:00Z", missing_plan: true }],
      new_companies: [{ company_id: "n1", name: "Nueva SA", signup_origin: "self", created_at: "2026-11-21T10:00:00Z" }],
      people_without_organization: [{ email: "p@x.com", kind: "startup", via: "public_link", created_at: "2026-11-22T10:00:00Z" }], links_summary: {},
    });
  links = () => [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url, method, body });
    if (url.includes("manage-plans")) {
      if (method === "POST") return post(body as Record<string, unknown>);
      const entity = new URL(url, "http://x").searchParams.get("entity") ?? "";
      if (entity === "funds") return funds();
      if (entity === "signup") return signup();
      if (entity === "signup_links") return json({ links: links(), next_cursor: null });
      if (entity === "seats") return json({ seats: [{ company_id: "c1", fund_id: "f1", status: "active", min_until: "2027-01-01T00:00:00+00:00" }, { company_id: "c2", fund_id: "f1", status: "active", min_until: null }], next_cursor: null });
      if (entity === "definitions") return json({ definitions: { basic: { display_name: "Basic", features: [], configured: true, ai_credits_monthly: 10 }, premium: { display_name: "Premium", features: [], configured: true, ai_credits_monthly: 50, ai_credits_monthly_fund_covered: 5 } } });
      return setting(entity);
    }
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme" }, { company_id: "c2", name: "Beta" }] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

describe("AdminPlansPage: acceso", () => {
  it("un rol que no es admin ve la pantalla de rol equivocado y no pide nada", () => {
    auth.v = { user: { id: "u" }, loading: false, isAdmin: false, role: "user" };
    wrap();
    expect(screen.queryByText("Ajustes de la plataforma")).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("AdminPlansPage: nombre (ADM-13)", () => {
  it("el H1 coincide con el rótulo del menú: Ajustes de la plataforma", async () => {
    wrap();
    expect(await screen.findByRole("heading", { level: 1, name: "Ajustes de la plataforma" })).toBeInTheDocument();
    expect(screen.queryByText(/Planes y cobros/)).toBeNull();
  });
});

describe("AdminPlansPage: fondos y seats", () => {
  it("ADM-25: página de primer nivel del menú, sin enlace 'Volver a Ecosistema'", async () => {
    wrap();
    await screen.findByText("Fondo Norte");
    expect(screen.queryByText(/Volver a Ecosistema/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Volver/ })).toBeNull();
  });

  it("lista conectadas, vigencia, seats y marca el fondo que vence en menos de 30 días", async () => {
    wrap();
    const row = (await screen.findByText("Fondo Norte")).closest("tr")!;
    expect(within(row).getByText("3 de 10")).toBeInTheDocument();
    expect(within(row).getByText("2 de 5 usadas")).toBeInTheDocument();
    expect(within(row).queryByTestId("expiry-flag-f1")).toBeNull();
    const soon = screen.getByText("Fondo Vence").closest("tr")!;
    expect(within(soon).getByTestId("expiry-flag-f2")).toHaveTextContent("Por vencer");
    expect(soon).toHaveTextContent("vence en 10 días");
  });

  it("la tabla es una región con nombre y enfocable por teclado, y las acciones de cada fila están en la fila (teléfono)", async () => {
    wrap("funds");
    const region = await screen.findByRole("region", { name: "Tabla de fondos y planes" });
    expect(region).toHaveAttribute("tabindex", "0");
    const row = screen.getByText("Fondo Norte").closest("tr")!;
    expect(within(row).getByRole("button", { name: "Editar el plan de Fondo Norte" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Quitar cobertura Premium en Fondo Norte" })).toBeInTheDocument();
  });

  it("ADM-20: la asignación Premium se llama 'Cobertura Premium' y ningún texto visible dice 'seat'", async () => {
    wrap("funds");
    await screen.findByText("Fondo Norte");
    expect(screen.getAllByText("Cobertura Premium").length).toBeGreaterThan(0);
    const visible = () => document.body.textContent + " " + Array.from(document.querySelectorAll("[aria-label],[title],label")).map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""} ${e.textContent ?? ""}`).join(" ");
    expect(visible()).not.toMatch(/seat/i);
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium en Fondo Norte" }));
    await screen.findByText("Startup con cobertura Premium");
    expect(visible()).not.toMatch(/seat/i);
  });

  it("no muestra etiqueta Basic ni Premium del fondo", async () => {
    wrap();
    const row = (await screen.findByText("Fondo Norte")).closest("tr")!;
    expect((row.textContent ?? "").replace(/cobertura Premium/gi, "")).not.toMatch(/Basic|Premium/);
  });

  it("un fondo sin plan se lista como 'Sin plan' y deja cargarlo", async () => {
    funds = () => json({ funds: [{ fund_id: "f9", name: "Fondo Nuevo", is_active: true, missing_plan: true, fund_plan: null }], next_cursor: null });
    wrap("funds");
    const row = (await screen.findByText("Sin plan")).closest("tr")!;
    expect(within(row).getByText("Sin plan")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: /Editar el plan de Fondo Nuevo/ })).toHaveTextContent("Cargar");
  });

  it("estado vacío y error con reintento", async () => {
    funds = () => json({ funds: [], next_cursor: null });
    const first = wrap();
    expect(await screen.findByText("Todavía no hay fondos.")).toBeInTheDocument();
    first.unmount();
    funds = () => json({ error: "x" }, 503);
    wrap();
    expect(await screen.findByText(/No pudimos cargar los planes de los fondos/, undefined, { timeout: 4000 })).toBeInTheDocument();
    funds = () => json({ funds: [fundRow("f1", "Fondo Norte")], next_cursor: null });
    fireEvent.click(screen.getAllByRole("button", { name: "Reintentar" })[0]);
    expect(await screen.findByText("Fondo Norte")).toBeInTheDocument();
  });

  it("editar manda solo lo cambiado (seats disponibles) con motivo, sin plan ni contadores", async () => {
    wrap("funds");
    fireEvent.click(await screen.findByRole("button", { name: "Editar el plan de Fondo Norte" }));
    fireEvent.change(await screen.findByLabelText(/Cobertura Premium disponible/), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText(/^Motivo/), { target: { value: "Ampliación acordada con el fondo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ action: "set_fund_plan", fund_id: "f1", seat_quota: 8, reason: "Ampliación acordada con el fondo" });
    expect(screen.queryByRole("combobox", { name: "Plan" })).toBeNull();
  });

  it("bajar el cupo por debajo de lo asignado pide confirmación y no envía hasta confirmar", async () => {
    wrap("funds");
    fireEvent.click(await screen.findByRole("button", { name: "Editar el plan de Fondo Norte" }));
    fireEvent.change(await screen.findByLabelText(/Cobertura Premium disponible/), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/^Motivo/), { target: { value: "Reducción acordada con el fondo" } });
    expect(screen.getByText(/El fondo tiene 2 startups con cobertura Premium y la nueva cobertura Premium disponible es 1. No se quita ninguna cobertura Premium/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Marca la confirmación para guardar.")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toMatchObject({ seat_quota: 1 });
  });

  it("409 pilot_cap_exceeded muestra el texto del servidor y no declara éxito", async () => {
    post = () => json({ error: "La suma de topes de conexión de los fondos activos pasaría a 30 y el límite del piloto es 20.", code: "pilot_cap_exceeded" }, 409);
    wrap("funds");
    fireEvent.click(await screen.findByRole("button", { name: "Editar el plan de Fondo Norte" }));
    fireEvent.change(await screen.findByLabelText(/Tope de startups conectadas/), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText(/^Motivo/), { target: { value: "Ampliación acordada con el fondo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("el límite del piloto es 20");
    const link = screen.getByRole("link", { name: "Abrir el límite (pestaña nueva)" });
    expect(link).toHaveAttribute("href", "/admin/plans?block=seats");
    expect(link).toHaveAttribute("target", "_blank");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("revocar un seat pide startup y motivo y manda fund_id, company_id y reason", async () => {
    wrap("funds");
    fireEvent.click(await screen.findByRole("button", { name: "Quitar cobertura Premium en Fondo Norte" }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    expect(await screen.findByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    typeReason("Pedido del fondo por error de asignación");
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    expect(await screen.findByText("Elige la startup a la que quieres quitar la cobertura Premium.")).toBeInTheDocument();
    await screen.findByRole("option", { name: "Acme" });
    fireEvent.change(screen.getByLabelText("Startup con cobertura Premium"), { target: { value: "c1" } });
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ action: "revoke_seat", fund_id: "f1", company_id: "c1", reason: "Pedido del fondo por error de asignación" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobertura Premium de Acme quitada."));
  });

  it("revocar un par sin seat: 404 seat_not_found se explica y no hay éxito falso", async () => {
    post = () => json({ error: "El seat no existe", code: "seat_not_found" }, 404);
    wrap("funds");
    fireEvent.click(await screen.findByRole("button", { name: "Quitar cobertura Premium en Fondo Norte" }));
    await screen.findByRole("option", { name: "Beta" });
    fireEvent.change(screen.getByLabelText("Startup con cobertura Premium"), { target: { value: "c2" } });
    typeReason("Pedido del fondo por error de asignación");
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esa startup no tiene cobertura Premium de ese fondo.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("revocar con la sesión vencida (401) lleva a /login conservando el destino y no declara éxito", async () => {
    post = () => json({ error: "No autenticado" }, 401);
    wrap("funds");
    fireEvent.click(await screen.findByRole("button", { name: "Quitar cobertura Premium en Fondo Norte" }));
    await screen.findByRole("option", { name: "Acme" });
    fireEvent.change(screen.getByLabelText("Startup con cobertura Premium"), { target: { value: "c1" } });
    typeReason("Pedido del fondo por error de asignación");
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalledTimes(1));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("revocar con 403 muestra que solo un admin puede", async () => {
    post = () => json({ error: "No autorizado" }, 403);
    wrap("funds");
    fireEvent.click(await screen.findByRole("button", { name: "Quitar cobertura Premium en Fondo Norte" }));
    await screen.findByRole("option", { name: "Acme" });
    fireEvent.change(screen.getByLabelText("Startup con cobertura Premium"), { target: { value: "c1" } });
    typeReason("Pedido del fondo por error de asignación");
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo un admin puede cambiar planes.");
  });
});

describe("AdminPlansPage: ajustes globales", () => {
  it("muestra el período mínimo, el límite total con la suma actual y el tope global 'sin efecto todavía'", async () => {
    wrap();
    expect(await screen.findByTestId("seat-min-months")).toHaveTextContent("3 meses");
    expect(await screen.findByTestId("pilot-values")).toHaveTextContent("12 de 20");
    const ai = await screen.findByTestId("ai-global-values");
    expect(ai).toHaveTextContent("apagado");
    expect(ai).not.toHaveTextContent("Sin efecto todavía");
  });

  it("si el tope global ya tiene efecto, no muestra la etiqueta", async () => {
    const base = setting;
    setting = (e) => (e === "ai_global" ? json({ ai_global: { enforce: true, monthly_cap_usd_cents: 5000, usd_per_credit_micro: 20, configured: true, effective: true } }) : base(e));
    wrap();
    const ai = await screen.findByTestId("ai-global-values");
    expect(ai).toHaveTextContent("encendido");
    expect(ai).toHaveTextContent("US$ 50,00");
    expect(ai).toHaveTextContent("US$ 0,00002");
    expect(ai).not.toHaveTextContent("Sin efecto todavía");
  });

  it("si el tope global está guardado en encendido pero sin efecto, no dice 'encendido'", async () => {
    const base = setting;
    setting = (e) => (e === "ai_global" ? json({ ai_global: { enforce: true, monthly_cap_usd_cents: 5000, usd_per_credit_micro: 20, configured: true, effective: false } }) : base(e));
    wrap();
    const ai = await screen.findByTestId("ai-global-values");
    expect(ai).toHaveTextContent("guardado, no activo");
    expect(ai).not.toHaveTextContent("encendido");
    expect(ai.textContent?.match(/no corta/g)).toHaveLength(1);
    expect(ai).not.toHaveTextContent("Sin efecto todavía");
  });

  it("edita el período mínimo con motivo y relee", async () => {
    wrap("seats");
    await screen.findByTestId("seat-min-months");
    fireEvent.click(screen.getByRole("button", { name: "Editar el período mínimo de la cobertura Premium" }));
    fireEvent.change(screen.getByLabelText("Meses"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    typeReason("Acuerdo comercial de seis meses");
    setting = (e) => (e === "seat_settings" ? json({ seat_settings: { min_months: 6, configured: true } }) : json({}));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ action: "set_seat_settings", min_months: 6, reason: "Acuerdo comercial de seis meses" });
    await waitFor(() => expect(screen.getByTestId("seat-min-months")).toHaveTextContent("6 meses"));
  });

  it("un período inválido no se envía", async () => {
    wrap("seats");
    await screen.findByTestId("seat-min-months");
    fireEvent.click(screen.getByRole("button", { name: "Editar el período mínimo de la cobertura Premium" }));
    fireEvent.change(screen.getByLabelText("Meses"), { target: { value: "13" } });
    typeReason("Acuerdo comercial de seis meses");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El período mínimo es de 1 a 12 meses.");
    expect(posts()).toHaveLength(0);
  });

  it("edita el límite total y el tope global de IA con motivo", async () => {
    wrap("seats");
    await screen.findByTestId("pilot-values");
    fireEvent.click(screen.getByRole("button", { name: "Editar el límite total de conexiones" }));
    fireEvent.change(screen.getByLabelText(/Máximo de conexiones entre todos los fondos/), { target: { value: "40" } });
    typeReason("Se suman dos fondos al piloto");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toMatchObject({ action: "set_pilot_settings", max_fund_connection_cap_total: 40 });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    openTab("IA");
    await screen.findByTestId("ai-global-values");
    fireEvent.click(screen.getByRole("button", { name: "Editar el tope global de IA" }));
    fireEvent.click(screen.getByLabelText("Encendido"));
    fireEvent.change(screen.getByLabelText(/Tope mensual \(dólares/), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText(/Costo por consulta/), { target: { value: "0,00002" } });
    typeReason("Dejo cargado el tope sin encender el corte");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1].body).toEqual({ action: "set_ai_global", enforce: true, monthly_cap_usd_cents: 5000, usd_per_credit_micro: 20, reason: "Dejo cargado el tope sin encender el corte" });
  });

  it("si el servidor rechaza el tope global, se muestra el motivo", async () => {
    post = () => json({ error: "Para encender el tope global hay que cargar monthly_cap_usd_cents y usd_per_credit_micro", code: "validation_error" }, 400);
    wrap("settings");
    await screen.findByTestId("ai-global-values");
    fireEvent.click(screen.getByRole("button", { name: "Editar el tope global de IA" }));
    fireEvent.click(screen.getByLabelText("Encendido"));
    typeReason("Pruebo encenderlo sin valores cargados");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("hay que cargar monthly_cap_usd_cents");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un ajuste que no carga muestra su error con Reintentar y los demás siguen", async () => {
    const base = setting;
    setting = (e) => (e === "pilot" ? json({ error: "x" }, 503) : base(e));
    wrap();
    expect(await screen.findByText(/No pudimos cargar los ajustes de límite total de conexiones/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(await screen.findByTestId("seat-min-months")).toBeInTheDocument();
  });

  it("incluye la tarjeta existente de IA por plan en la pestaña IA", async () => {
    wrap("settings");
    expect(await screen.findByText("Tope mensual de IA por plan")).toBeVisible();
  });

  it("incluye la tarjeta existente de invitaciones en la pestaña Altas y registro", async () => {
    wrap("invitations");
    expect(await screen.findByText("Invitación de startups por los fondos")).toBeVisible();
  });
});
