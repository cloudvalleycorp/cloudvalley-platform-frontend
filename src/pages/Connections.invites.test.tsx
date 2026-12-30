import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";
import { FundInvitationsSection } from "@/components/connections/FundInvitationsSection";
import { useFundInviteGate } from "@/lib/fundPlan";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let fundPlan: Record<string, unknown>;
let listResponse: () => Response;
let connections: Record<string, unknown>[];
// Con una conexión activa la sección de invitaciones se ve aunque no haya ninguna enviada.
const CONNECTED = {
  connection_id: "c1_f1", status: "connected", direction: "received", counterpart_id: "c1", counterpart_name: "Acme", counterpart_type: "company",
  message: null, requested_by_name: "Ana", created_at: "2026-11-01T10:00:00Z", responded_at: "2026-11-02T10:00:00Z", batch: null, year: null,
};
let postResponse: (body: Record<string, unknown>) => Response | Promise<Response>;

const fp = (over: Record<string, unknown> = {}) => ({
  plan: "basic", plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 3, reserved_invites_count: 1,
  occupied: 4, available: 1, can_manage: true, invitations_enabled: true, pending_invitations_count: 0, ...over,
});
const inv = (over: Record<string, unknown> = {}) => ({
  invitation_id: "i1", email: "nueva@startup.com", status: "pending", created_at: "2026-11-10T10:00:00Z", expires_at: "2026-11-24T10:00:00Z",
  last_sent_at: "2026-11-10T10:00:00Z", send_count: 1, created_by_name: "Ana", delivery: "sent", attention: null,
  last_redeem_attempt_at: null, company_id: null, company_name: null, ...over,
});
const listBody = (invitations: Record<string, unknown>[]) => ({ invitations, next_cursor: null, summary: {}, quota: {} });

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  fundPlan = { fund_plan: fp() };
  listResponse = () => json(listBody([]));
  connections = [CONNECTED];
  postResponse = () => json({ results: [] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, method, body });
    if (url.includes("get-plan")) return json(fundPlan);
    if (url.includes("manage-fund-invitations") && url.includes("entity=links")) return json({ links: [], next_cursor: null });
    if (url.includes("manage-fund-invitations") && url.includes("entity=cohorts")) return json({ cohorts: [] });
    if (url.includes("manage-fund-invitations")) return method === "POST" ? postResponse(body) : listResponse();
    if (url.includes("manage-fund-seats")) return json({ quota: { total: 0, used: 0, free: 0 }, min_months: 3, startups: [], next_cursor: null });
    if (url.includes("list-connections")) return json({ connections });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const asOwner = () => (auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: true, email: "a@b.c" });
const asMember = () => (auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: false, email: "m@b.c" });
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);
const renderIt = () =>
  render(
    <MemoryRouter>
      <Connections />
    </MemoryRouter>,
    { wrapper },
  );
const posts = () => calls.filter((c) => c.method === "POST" && c.url.includes("manage-fund-invitations"));

describe("useFundInviteGate", () => {
  it("el gate de invitar no bloquea por cupo lleno", async () => {
    fundPlan = { fund_plan: fp({ available: 0, occupied: 5, connected_count: 4 }) };
    const { result } = renderHook(() => useFundInviteGate(true), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.cause).toBeNull();
  });

  it("devuelve la causa por plan faltante, vencido o interruptor apagado", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [fp({ state: "not_configured", plan: null, connection_cap: null }), "plan_missing"],
      [fp({ state: "expired", plan_valid_until: "2026-10-31" }), "plan_expired"],
      [fp({ invitations_enabled: false }), "switch_off"],
    ];
    for (const [plan, cause] of cases) {
      fundPlan = { fund_plan: plan };
      const { result, unmount } = renderHook(() => useFundInviteGate(true), { wrapper });
      await waitFor(() => expect(result.current.cause).toBe(cause));
      unmount();
    }
  });
});

describe("Invitar startups nuevas desde Conexiones", () => {
  it("con el cupo lleno el dueño igual puede invitar", async () => {
    fundPlan = { fund_plan: fp({ available: 0, occupied: 5, connected_count: 4 }) };
    asOwner();
    renderIt();
    expect(await screen.findByRole("button", { name: "Invitar startups" })).toBeEnabled();
  });

  it("bloquea por plan vencido y por interruptor apagado con la causa en texto", async () => {
    fundPlan = { fund_plan: fp({ state: "expired", plan_valid_until: "2026-10-31" }) };
    asOwner();
    const first = renderIt();
    // Un solo aviso por causa: el del plan vencido cubre también las invitaciones.
    expect(await screen.findByText(/No puedes conectar startups nuevas/)).toBeInTheDocument();
    expect(screen.getAllByText(/venció/)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Invitar startups" })).not.toBeInTheDocument();
    first.unmount();

    fundPlan = { fund_plan: fp({ invitations_enabled: false }) };
    renderIt();
    expect(await screen.findByText("Esta función aún no está activa para tu fondo. Escribe a team@cloudvalley.vc.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invitar startups" })).not.toBeInTheDocument();
  });

  it("INV-37: explica los lugares y deja dos caminos visibles: invitar (principal) y buscar", async () => {
    asOwner();
    renderIt();
    expect(
      await screen.findByText("Cada startup conectada usa uno de tus lugares disponibles. Las solicitudes a startups que ya están en CloudValley lo reservan hasta que responden o vencen."),
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Invitar startups" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Buscar en CloudValley" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Solicitar conexión/ })).not.toBeInTheDocument();
  });

  it("INV-37: con las invitaciones apagadas no queda un botón muerto y buscar sigue disponible, con la lista vacía", async () => {
    fundPlan = { fund_plan: fp({ invitations_enabled: false }) };
    connections = [];
    asOwner();
    renderIt();
    expect(await screen.findByText("Esta función aún no está activa para tu fondo. Escribe a team@cloudvalley.vc.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Buscar en CloudValley" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Invitar startups/ })).not.toBeInTheDocument();
  });

  it("INV-37: el miembro no tiene botones para sumar startups y lee la nota aunque no haya nada", async () => {
    connections = [];
    asMember();
    renderIt();
    expect(await screen.findByText("Solo el dueño del fondo envía, reenvía y revoca invitaciones, y asigna y quita cobertura Premium.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invitar startups|Buscar en CloudValley|Solicitar conexión/ })).not.toBeInTheDocument();
  });

  it("el miembro ve la lista completa con el correo y sin botones de acción", async () => {
    listResponse = () => json(listBody([inv()]));
    asMember();
    renderIt();
    expect(await screen.findByText("nueva@startup.com")).toBeInTheDocument();
    expect(screen.getByText("Solo el dueño del fondo envía, reenvía y revoca invitaciones, y asigna y quita cobertura Premium.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invitar startups/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Revocar/ })).not.toBeInTheDocument();
  });

  it("muestra attention y last_redeem_attempt_at en la fila", async () => {
    listResponse = () =>
      json(
        listBody([
          inv({ attention: "cap_reached", last_redeem_attempt_at: "2026-11-12T15:00:00Z" }),
          inv({ invitation_id: "i2", email: "otra@startup.com", attention: "plan_unavailable", last_redeem_attempt_at: "2026-11-13T15:00:00Z" }),
        ]),
      );
    asOwner();
    renderIt();
    expect(await screen.findByText(/Intentó aceptar y no había lugares disponibles/)).toHaveTextContent(/12\/11\/2026|12 de noviembre|11\/12\/2026/);
    expect(screen.getByText(/Intentó aceptar y el plan del fondo no lo permitió/)).toHaveTextContent(/13\/11\/2026|13 de noviembre|11\/13\/2026/);
  });

  it("avisa cuando hay más pendientes que lugares disponibles", async () => {
    fundPlan = { fund_plan: fp({ available: 1, pending_invitations_count: 3 }) };
    asOwner();
    renderIt();
    expect(
      await screen.findByText("Tienes más invitaciones enviadas que lugares disponibles. Las primeras en aceptarse ocupan esos lugares. Para ampliar el tope, escribe a team@cloudvalley.vc."),
    ).toBeInTheDocument();
  });

  it("estado de carga, vacío y error de la lista", async () => {
    let release: (r: Response) => void = () => {};
    listResponse = () => new Promise<Response>((r) => (release = r)) as unknown as Response;
    asOwner();
    renderIt();
    expect(await screen.findByLabelText("Cargando invitaciones")).toBeInTheDocument();
    release(json(listBody([])));
    expect(await screen.findByText("Todavía no has enviado invitaciones a startups nuevas.")).toBeInTheDocument();
  });

  it("error de lista: mensaje y Reintentar sin mostrar sesión vencida por un 403", async () => {
    listResponse = () => json({ error: "x", code: "owner_required" }, 403);
    asOwner();
    renderIt();
    expect(await screen.findByText(/No pudimos cargar las invitaciones/)).toBeInTheDocument();
    expect(screen.queryByText(/sesión venció/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("envía varios correos, muestra el resultado por correo y recarga la lista", async () => {
    postResponse = () =>
      json({
        results: [
          { email: "a@x.com", status: "sent", invitation_id: "n1" },
          { email: "b@x.com", status: "already_pending" },
          { email: "malo", status: "invalid_email" },
        ],
        warnings: { slots: { free: 1, pending: 3 } },
      });
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Invitar startups" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Correos"), { target: { value: "A@x.com, b@x.com\nmalo a@x.com" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ action: "create", emails: ["a@x.com", "b@x.com", "malo"] });
    expect(await within(dialog).findByText(/Enviada/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Ya tenía una invitación pendiente/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Correo no válido/)).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.method === "GET" && c.url.includes("manage-fund-invitations")).length).toBeGreaterThan(1));
  });

  it("doble clic en Enviar invitación envía una sola vez", async () => {
    let release: (r: Response) => void = () => {};
    postResponse = () => new Promise<Response>((r) => (release = r));
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Invitar startups" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Correos"), { target: { value: "a@x.com" } });
    const send = within(dialog).getByRole("button", { name: "Enviar invitación" });
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(posts()).toHaveLength(1));
    release(json({ results: [{ email: "a@x.com", status: "sent" }] }));
    await within(dialog).findByText(/Enviada/);
    expect(posts()).toHaveLength(1);
  });

  it("valida en el cliente: sin correos o más de 10 no envía", async () => {
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Invitar startups" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
    expect(await within(dialog).findByText("Escribe al menos un correo.")).toBeInTheDocument();
    const many = Array.from({ length: 11 }, (_, i) => `u${i}@x.com`).join(", ");
    fireEvent.change(within(dialog).getByLabelText("Correos"), { target: { value: many } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
    expect(await within(dialog).findByText("Puedes invitar hasta 10 correos por vez.")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it("error del servidor al enviar se explica en el diálogo, sin sesión vencida por un 403", async () => {
    postResponse = () => json({ error: "x", code: "plan_expired" }, 403);
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Invitar startups" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Correos"), { target: { value: "a@x.com" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
    expect(await within(dialog).findByText(/El plan de tu fondo venció/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/sesión venció/)).not.toBeInTheDocument();
  });

  it("Reenviar y Revocar: el dueño los ve, llaman al servidor y recargan", async () => {
    listResponse = () => json(listBody([inv(), inv({ invitation_id: "i3", email: "usada@x.com", status: "redeemed" })]));
    postResponse = () => json({});
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar invitación a nueva@startup.com" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ action: "resend", invitation_id: "i1" });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    // La aceptada no se reenvía ni se revoca.
    expect(screen.queryByRole("button", { name: /usada@x.com/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revocar invitación a nueva@startup.com" }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Revocar" }));
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1].body).toMatchObject({ action: "revoke", invitation_id: "i1", reason_code: "no_longer_needed" });
  });

  it("AUD-546: el motivo de revocar queda fuera de la descripción y un estado desconocido no sale crudo", async () => {
    listResponse = () => json(listBody([inv(), inv({ invitation_id: "i9", email: "otra@x.com", status: "algo_nuevo" })]));
    asOwner();
    renderIt();
    expect(await screen.findByText(/En revisión/)).toBeInTheDocument();
    expect(screen.queryByText("algo_nuevo")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revocar invitación a nueva@startup.com" }));
    const confirm = await screen.findByRole("alertdialog");
    const reason = within(confirm).getByLabelText("Motivo");
    const describedBy = confirm.getAttribute("aria-describedby");
    expect(describedBy && document.getElementById(describedBy)?.contains(reason)).toBeFalsy();
  });

  it("AUD-547: con 'Crear batch' abierto y sin confirmar no se envía la invitación", async () => {
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Invitar startups" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Correos"), { target: { value: "x@y.com" } });
    fireEvent.change(within(dialog).getByLabelText("Batch (opcional)"), { target: { value: "__create__" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Enviar/ }));
    expect(await within(dialog).findByText(/Pulsa "Crear batch" o elige "Sin batch"/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it("un cooldown de reenvío se explica sin éxito falso", async () => {
    listResponse = () => json(listBody([inv()]));
    postResponse = () => json({ error: "x", code: "resend_cooldown", retry_after_seconds: 30 }, 429);
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar invitación a nueva@startup.com" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toMatch(/Espera un momento/);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("doble clic en Reenviar manda un solo POST", async () => {
    listResponse = () => json(listBody([inv()]));
    postResponse = () => new Promise<Response>(() => {});
    asOwner();
    renderIt();
    const b = await screen.findByRole("button", { name: "Reenviar invitación a nueva@startup.com" });
    fireEvent.click(b);
    fireEvent.click(b);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()).toHaveLength(1);
  });

  it("doble clic en Revocar manda un solo POST", async () => {
    listResponse = () => json(listBody([inv()]));
    postResponse = () => new Promise<Response>(() => {});
    asOwner();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Revocar invitación a nueva@startup.com" }));
    const ok = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Revocar" });
    fireEvent.click(ok);
    fireEvent.click(ok);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()).toHaveLength(1);
  });

  it("fondo sin conexiones ni invitaciones: los botones están una sola vez, en el vacío, y 'Invitar startups' abre el diálogo", async () => {
    connections = [];
    asOwner();
    renderIt();
    expect(await screen.findByText("Aquí verás las startups conectadas con tu fondo.")).toBeInTheDocument();
    const invite = await screen.findByRole("button", { name: "Invitar startups" });
    expect(screen.getAllByRole("button", { name: "Invitar startups" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Buscar en CloudValley" })).toHaveLength(1);
    fireEvent.click(invite);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Invitar startups");
  });

  it("la sección es solo la lista 'Invitaciones enviadas', sin botón de invitar propio", async () => {
    listResponse = () => json(listBody([inv()]));
    render(<FundInvitationsSection isOwner />, { wrapper });
    expect(await screen.findByRole("heading", { name: "Invitaciones enviadas" })).toBeInTheDocument();
    expect(await screen.findByText("nueva@startup.com")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invitar startups/ })).not.toBeInTheDocument();
  });
});
