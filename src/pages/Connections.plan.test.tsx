import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let fundPlan: Record<string, unknown> | Response;
let decideResponse: () => Response;
let requestResponse: () => Response;
let connections: Record<string, unknown>[];

const conn = (over: Record<string, unknown>) => ({
  connection_id: "k1", status: "pending", direction: "received", counterpart_id: "x1", counterpart_name: "Acme",
  counterpart_type: "company", message: null, requested_by_name: "Ana", created_at: "2026-11-01T00:00:00Z", responded_at: null,
  batch: null, year: null, counterpart_logo_url: null, counterpart_vertical: null, counterpart_website_url: null, counterpart_linkedin_url: null, ...over,
});
const fp = (over: Record<string, unknown> = {}) => ({
  plan: "basic", plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 3, reserved_invites_count: 1, occupied: 4, available: 1, can_manage: true, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  fundPlan = { fund_plan: fp() };
  connections = [conn({})];
  decideResponse = () => json({ status: "connected" });
  requestResponse = () => json({ connection_id: "k2" }, 201);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.includes("get-plan")) return fundPlan instanceof Response ? fundPlan : json(fundPlan);
    if (url.includes("list-connections")) return json({ connections });
    if (url.includes("decide-connection")) return decideResponse();
    if (url.includes("request-connection")) return requestResponse();
    if (url.includes("list-connection-targets")) return json({ targets: [{ id: "t1", name: "Beta" }] });
    if (url.includes("list-report-shares")) return json({ shares: [] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const asFund = () => (auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: true, email: "a@b.c", fund_name: "Fondo Norte" });
const asStartup = () => (auth.v = { user: { id: "u" }, loading: false, role: "user", isAdmin: false, fund_id: null, company_id: "c1", is_owner: true, email: "a@b.c", company_name: "Acme" });
const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Connections />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const posts = (path: string) => calls.filter((c) => c.method === "POST" && c.url.includes(path));

describe("Conexiones del fondo: cupo", () => {
  it("con cupo, Aprobar e invitar están habilitados", async () => {
    asFund();
    renderIt();
    expect(await screen.findByRole("button", { name: "Aprobar" })).toBeEnabled();
    expect(await screen.findByRole("button", { name: "Buscar en CloudValley" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Invitar startups" })).toBeEnabled();
    expect(screen.queryByText(/Llegaste al máximo/)).not.toBeInTheDocument();
  });

  it("sin cupo, Aprobar e invitar quedan deshabilitados y la causa se lee en pantalla, en tú", async () => {
    fundPlan = { fund_plan: fp({ available: 0, occupied: 5, connected_count: 4, reserved_invites_count: 1 }) };
    asFund();
    renderIt();
    const approve = await screen.findByRole("button", { name: "Aprobar" });
    await waitFor(() => expect(approve).toBeDisabled());
    expect(screen.getByRole("button", { name: "Buscar en CloudValley" })).toBeDisabled();
    const cause = screen.getByRole("status");
    expect(cause).toHaveTextContent("Llegaste al máximo de startups conectadas de tu plan. Para ampliarlo, escribe a team@cloudvalley.vc.");
    expect(approve).toHaveAttribute("aria-describedby", cause.id);
  });

  it("plan vencido: la causa dice que puede seguir viendo lo compartido y no conectar nuevas", async () => {
    fundPlan = { fund_plan: fp({ state: "expired", plan_valid_until: "2026-10-31" }) };
    asFund();
    renderIt();
    await screen.findByText(/No puedes conectar startups nuevas/);
    const notice = document.getElementById("no-slots-cause")!;
    expect(notice).toHaveTextContent("El plan de tu fondo venció el 31 de octubre de 2026. No puedes conectar startups nuevas. Para renovarlo, escribe a team@cloudvalley.vc.");
    expect(within(notice).getByRole("link", { name: "team@cloudvalley.vc" })).toHaveAttribute("href", "mailto:team@cloudvalley.vc");
    expect(screen.getByRole("button", { name: "Aprobar" })).toBeDisabled();
  });

  it("fondo sin plan configurado: no puede conectar y la causa lo dice", async () => {
    fundPlan = { fund_plan: fp({ state: "not_configured", plan: null, connection_cap: null, available: 0 }) };
    asFund();
    renderIt();
    await screen.findByText(/Tu fondo todavía no tiene un plan configurado\./);
    expect(document.getElementById("no-slots-cause")).toHaveTextContent("Tu fondo todavía no tiene un plan configurado. Escribe a team@cloudvalley.vc y lo configuramos.");
    expect(screen.getByRole("button", { name: "Aprobar" })).toBeDisabled();
  });

  it("sin plan y sin conexiones: ni la ayuda de lugares ni 'cuando haya lugares' (la causa real es el plan)", async () => {
    connections = [];
    fundPlan = { fund_plan: fp({ state: "not_configured", plan: null, connection_cap: null, available: 0 }) };
    asFund();
    renderIt();
    expect(await screen.findByText(/Tu fondo todavía no tiene un plan configurado/)).toBeInTheDocument();
    expect(screen.getAllByText(/plan configurado/)).toHaveLength(1);
    expect(screen.queryByText(/Cada startup conectada usa uno de tus lugares/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cuando haya lugares disponibles/)).not.toBeInTheDocument();
  });

  it("plan vencido sin conexiones: un solo aviso de la causa y sin 'lugares disponibles'", async () => {
    connections = [];
    fundPlan = { fund_plan: fp({ state: "expired", plan_valid_until: "2026-10-31" }) };
    asFund();
    renderIt();
    await screen.findByText(/El plan de tu fondo venció/);
    expect(screen.getAllByText(/venció/)).toHaveLength(1);
    expect(screen.queryByText(/lugares disponibles/)).not.toBeInTheDocument();
    expect(screen.queryByText(/siguen conectadas/)).not.toBeInTheDocument(); // sin conexiones sería falso
  });

  it("cupo lleno sin conexiones: el texto habla de conectar y de invitar, igual que los botones", async () => {
    connections = [];
    fundPlan = { fund_plan: fp({ available: 0, occupied: 5, connected_count: 5, reserved_invites_count: 0 }) };
    asFund();
    renderIt();
    expect(await screen.findByText(/Podrás conectar startups cuando haya lugares disponibles\. Mientras tanto, puedes invitar startups nuevas por correo\./)).toBeInTheDocument();
    expect(screen.queryByText(/solicitar conexiones/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invitar startups" })).toBeEnabled();
  });

  it("miembro del fondo sin conexiones: una sola nota de que solo el dueño invita", async () => {
    connections = [];
    auth.v = { ...auth.v, is_owner: false };
    asFund();
    auth.v = { ...auth.v, is_owner: false };
    renderIt();
    expect(await screen.findByText("Cuando una startup se conecte con tu fondo, la verás aquí.")).toBeInTheDocument();
    expect(screen.getAllByText(/Solo el dueño/)).toHaveLength(1);
  });

  it("si no se pudo leer el plan no se bloquea nada: decide el servidor", async () => {
    fundPlan = json({}, 500);
    asFund();
    renderIt();
    expect(await screen.findByRole("button", { name: "Aprobar" })).toBeEnabled();
  });

  it("aunque el cliente lo permita, el 409 del servidor se explica en tú", async () => {
    decideResponse = () => json({ error: "x", code: "connection_limit_reached" }, 409);
    asFund();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    fireEvent.click(await within(await screen.findByRole("alertdialog")).findByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe("Llegaste al máximo de startups conectadas de tu plan. Para ampliarlo, escribe a team@cloudvalley.vc.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un 503 es reintentable: el aviso trae la acción Reintentar y repite el mismo pedido", async () => {
    let n = 0;
    decideResponse = () => (++n === 1 ? json({ error: "x", code: "temporarily_unavailable" }, 503) : json({ status: "connected" }));
    asFund();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    fireEvent.click(await within(await screen.findByRole("alertdialog")).findByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const [message, opts] = toast.error.mock.calls[0];
    expect(message).toBe("El servicio no está disponible por un momento. Inténtalo nuevamente en unos segundos.");
    expect(opts.action.label).toBe("Reintentar");
    opts.action.onClick();
    await waitFor(() => expect(posts("decide-connection")).toHaveLength(2));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Conexión aprobada"));
  });
});

describe("Conexiones de la startup: nunca ve tope ni plan del fondo", () => {
  beforeEach(() => {
    asStartup();
    connections = [conn({ direction: "sent", counterpart_name: "Fondo Norte", counterpart_type: "fund" })];
  });

  it("no pide el plan del fondo: get-plan no se llama", async () => {
    renderIt();
    await screen.findByText("Fondo Norte");
    expect(calls.some((c) => c.url.includes("get-plan"))).toBe(false);
  });

  it("una solicitud enviada dice solo 'Pendiente de aprobación del fondo'", async () => {
    renderIt();
    expect(await screen.findByText(/Pendiente de aprobación del fondo/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/tope|cupo|plan del fondo|máximo de startups/i);
  });

  it("aprobar una invitación vencida muestra el texto genérico, sin explicar por qué", async () => {
    connections = [conn({ direction: "received", counterpart_name: "Fondo Norte", counterpart_type: "fund" })];
    decideResponse = () => json({ error: "x", code: "invitation_unavailable" }, 409);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    fireEvent.click(await within(await screen.findByRole("alertdialog")).findByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe("Esta invitación ya no está vigente. Pídele al fondo que la reenvíe.");
  });

  it("si por error llegara connection_limit_reached, la startup recibe un texto genérico que no revela nada", async () => {
    connections = [conn({ direction: "received", counterpart_name: "Fondo Norte", counterpart_type: "fund" })];
    decideResponse = () => json({ error: "x", code: "connection_limit_reached" }, 409);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    fireEvent.click(await within(await screen.findByRole("alertdialog")).findByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(String(toast.error.mock.calls[0][0])).not.toMatch(/tope|máximo|plan/i);
  });
});
