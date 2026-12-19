import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AiCreditsPlansCard } from "@/components/admin/AiCreditsPlansCard";
import { FundPlanPanel } from "@/components/admin/FundPlanPanel";
import { InvitationSettingsCard } from "@/components/admin/InvitationSettingsCard";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let routes: (url: string, method: string, body: Record<string, unknown> | null) => Response | Promise<Response> | undefined;
let invitations: Record<string, unknown>[];
let fundPlan: Record<string, unknown>;

const inv = (over: Record<string, unknown> = {}) => ({
  invitation_id: "i1",
  email: "ana@startup.com",
  status: "pending",
  created_at: "2026-11-01T10:00:00Z",
  expires_at: "2026-11-20T10:00:00Z",
  last_sent_at: null,
  send_count: 1,
  created_by_name: "Dueño",
  delivery: null,
  attention: null,
  last_redeem_attempt_at: null,
  company_id: null,
  company_name: null,
  admin_blocked_reason: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  routes = () => undefined;
  invitations = [inv()];
  fundPlan = { plan: "basic", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, plan_valid_until: null, ai_credits_monthly: 100, invitations_enabled: false, invite_daily_max: 20 };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url, method, body });
    const custom = routes(url, method, body);
    if (custom) return custom;
    if (url.includes("manage-fund-invitations")) return json({ invitations, next_cursor: null, summary: {}, quota: {} });
    if (url.includes("entity=funds")) return json({ funds: [{ fund_id: "f1", name: "Fondo Norte", is_active: true, missing_plan: false, fund_plan: fundPlan }], next_cursor: null });
    if (url.includes("entity=definitions"))
      return json({ definitions: { basic: { ai_credits_monthly: 150 }, premium: { ai_credits_monthly: 600, ai_credits_monthly_fund_covered: null } } });
    return json({ ok: true });
  });
});
afterEach(() => vi.restoreAllMocks());

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
const posts = (path: string) => calls.filter((c) => c.method === "POST" && c.url.includes(path));
const reason = (v: string) => fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: v } });

describe("Admin: interruptor de invitaciones por fondo", () => {
  it("muestra el estado y guarda con set_fund_plan, motivo y solo lo cambiado", async () => {
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    expect(await screen.findByText(/Apagadas · tope diario 20/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Configurar invitaciones" }));
    fireEvent.click(screen.getByRole("switch", { name: "Invitaciones activadas" }));
    fireEvent.change(screen.getByLabelText(/Tope diario de invitaciones/), { target: { value: "30" } });
    reason("Piloto acordado con el fondo");
    expect(screen.getByText(/Vas a activar las invitaciones/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts("manage-plans")).toHaveLength(1));
    expect(posts("manage-plans")[0].body).toEqual({ action: "set_fund_plan", fund_id: "f1", invitations_enabled: true, invite_daily_max: 30, reason: "Piloto acordado con el fondo" });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });

  it("exige motivo de 10 a 500 y un tope entero positivo, y no envía", async () => {
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Configurar invitaciones" }));
    fireEvent.click(screen.getByRole("switch", { name: "Invitaciones activadas" }));
    reason("corto");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/El motivo es obligatorio: entre 10 y 500/)).toBeInTheDocument();
    reason("Motivo suficiente");
    fireEvent.change(screen.getByLabelText(/Tope diario de invitaciones/), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/entero de 1 en adelante/)).toBeInTheDocument();
    expect(posts("manage-plans")).toHaveLength(0);
  });

  it("covered_required (409) explica que falta cargar el cupo cubierto de Premium", async () => {
    fundPlan = { ...fundPlan, plan: "premium" };
    routes = (url, method) => (method === "POST" && url.includes("manage-plans") ? json({ error: "x", code: "covered_required" }, 409) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Configurar invitaciones" }));
    fireEvent.click(screen.getByRole("switch", { name: "Invitaciones activadas" }));
    reason("Piloto acordado con el fondo");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/tope de consultas de IA de las startups cubiertas/);
  });

  it("ADM-13: con code covered_required ofrece 'Ir a Ajustes de la plataforma' (por la causa, no por el texto) y el enlace cierra el diálogo", async () => {
    fundPlan = { ...fundPlan, plan: "premium" };
    routes = (url, method) => (method === "POST" && url.includes("manage-plans") ? json({ error: "texto cualquiera", code: "covered_required" }, 409) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Configurar invitaciones" }));
    fireEvent.click(screen.getByRole("switch", { name: "Invitaciones activadas" }));
    reason("Piloto acordado con el fondo");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    const link = await screen.findByRole("link", { name: "Ir a Ajustes de la plataforma" });
    expect(link).toHaveAttribute("href", "/admin/plans?bloque=ajustes");
    expect(screen.queryByText(/Planes y cobros/)).toBeNull();
    fireEvent.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("ADM-13: un error de otra causa no ofrece el enlace a Ajustes de la plataforma", async () => {
    routes = (url, method) => (method === "POST" && url.includes("manage-plans") ? json({ error: "Falló algo en Ajustes de la plataforma", code: "otra" }, 409) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Configurar invitaciones" }));
    fireEvent.click(screen.getByRole("switch", { name: "Invitaciones activadas" }));
    reason("Piloto acordado con el fondo");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("link", { name: /Ir a/ })).toBeNull();
  });

  it("doble clic en Guardar dentro del mismo act envía una sola vez", async () => {
    let release: (r: Response) => void = () => undefined;
    routes = (url, method) => (method === "POST" && url.includes("manage-plans") ? new Promise<Response>((r) => (release = r)) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Configurar invitaciones" }));
    fireEvent.click(screen.getByRole("switch", { name: "Invitaciones activadas" }));
    reason("Piloto acordado con el fondo");
    const save = screen.getByRole("button", { name: "Guardar" });
    act(() => {
      fireEvent.click(save);
      fireEvent.click(save);
    });
    expect(posts("manage-plans")).toHaveLength(1);
    await act(async () => release(json({ ok: true })));
  });
});

describe("Admin: invitaciones de un fondo", () => {
  it("pide la lista con fund_id y muestra correo, estado y admin_blocked_reason", async () => {
    invitations = [inv({ admin_blocked_reason: "ineligible_email" }), inv({ invitation_id: "i2", email: "b@startup.com", admin_blocked_reason: "codigo_nuevo" })];
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    expect(await screen.findByText("ana@startup.com")).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("manage-fund-invitations") && c.url.includes("fund_id=f1"))).toBe(true);
    expect(screen.getByText(/Motivo del bloqueo: El correo ya tiene una cuenta en CloudValley/)).toBeInTheDocument();
    expect(screen.queryByText(/ineligible_email/)).not.toBeInTheDocument();
    expect(screen.getByText("Motivo del bloqueo: codigo_nuevo")).toBeInTheDocument();
  });

  it("estado vacío y error con reintento", async () => {
    invitations = [];
    const { unmount } = wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    expect(await screen.findByText("Este fondo todavía no envió invitaciones.")).toBeInTheDocument();
    unmount();
    routes = (url) => (url.includes("manage-fund-invitations") ? json({ code: "x" }, 503) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    expect(await screen.findByText(/No pudimos cargar las invitaciones/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("revoca con motivo de 10 a 500 mostrando la confirmación, y manda reason (no reason_code)", async () => {
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Revocar invitación a ana@startup.com" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/dejará de servir/)).toBeInTheDocument();
    reason("corto");
    fireEvent.click(within(dialog).getByRole("button", { name: "Revocar" }));
    expect(await within(dialog).findByText(/El motivo es obligatorio: entre 10 y 500/)).toBeInTheDocument();
    expect(posts("manage-fund-invitations")).toHaveLength(0);
    reason("Correo cargado por error");
    fireEvent.click(within(dialog).getByRole("button", { name: "Revocar" }));
    await waitFor(() => expect(posts("manage-fund-invitations")).toHaveLength(1));
    expect(posts("manage-fund-invitations")[0].body).toEqual({ action: "revoke", invitation_id: "i1", reason: "Correo cargado por error" });
  });

  it("una invitación aceptada no ofrece revocar y remite a desconectar la startup", async () => {
    invitations = [inv({ status: "redeemed", company_name: "Acme" })];
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    await screen.findByText("ana@startup.com");
    expect(screen.queryByRole("button", { name: /Revocar invitación/ })).not.toBeInTheDocument();
    expect(screen.getByText(/desconecta la startup/)).toBeInTheDocument();
  });

  it("409 invitation_not_revocable se muestra con el texto que remite a desconectar", async () => {
    routes = (url, method) => (method === "POST" && url.includes("manage-fund-invitations") ? json({ code: "invitation_not_revocable" }, 409) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Revocar invitación a ana@startup.com" }));
    reason("Correo cargado por error");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Revocar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/desconecta la startup/);
  });

  it("doble clic en Revocar dentro del mismo act envía una sola vez", async () => {
    let release: (r: Response) => void = () => undefined;
    routes = (url, method) => (method === "POST" && url.includes("manage-fund-invitations") ? new Promise<Response>((r) => (release = r)) : undefined);
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    fireEvent.click(await screen.findByRole("button", { name: "Revocar invitación a ana@startup.com" }));
    reason("Correo cargado por error");
    const btn = within(await screen.findByRole("dialog")).getByRole("button", { name: "Revocar" });
    act(() => {
      fireEvent.click(btn);
      fireEvent.click(btn);
    });
    expect(posts("manage-fund-invitations")).toHaveLength(1);
    await act(async () => release(json({ ok: true })));
  });
});

describe("Admin: ajustes globales de invitación", () => {
  const fill = () => {
    fireEvent.click(screen.getByRole("radio", { name: "Activadas" }));
    fireEvent.change(screen.getByLabelText(/Tope diario por fondo/), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText(/Tope semanal por correo/), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText(/Espera para reenviar/), { target: { value: "3600" } });
    reason("Ajuste inicial del piloto");
  };

  it("envía set_invitation_settings con todos los campos y el motivo", async () => {
    wrap(<InvitationSettingsCard />);
    fireEvent.click(screen.getByRole("button", { name: "Editar ajustes de invitación" }));
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts("manage-plans")).toHaveLength(1));
    expect(posts("manage-plans")[0].body).toEqual({
      action: "set_invitation_settings",
      enabled: true,
      fund_daily_max: 50,
      recipient_weekly_max: 5,
      resend_cooldown_seconds: 3600,
      reason: "Ajuste inicial del piloto",
    });
  });

  it("muestra un resumen del impacto que refleja enabled y los valores", async () => {
    wrap(<InvitationSettingsCard />);
    fireEvent.click(screen.getByRole("button", { name: "Editar ajustes de invitación" }));
    expect(screen.getByText(/Vas a reemplazar los cuatro valores vigentes para todos los fondos/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Apagadas" }));
    fireEvent.change(screen.getByLabelText(/Tope diario por fondo/), { target: { value: "50" } });
    expect(screen.getByText(/quedarán apagadas para todos los fondos/)).toBeInTheDocument();
    expect(screen.getByText(/tope diario por fondo 50/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Activadas" }));
    expect(screen.getByText(/encendidas, siempre que cada fondo también las tenga activadas/)).toBeInTheDocument();
  });

  it("valida los rangos y el motivo antes de enviar", async () => {
    wrap(<InvitationSettingsCard />);
    fireEvent.click(screen.getByRole("button", { name: "Editar ajustes de invitación" }));
    fill();
    fireEvent.change(screen.getByLabelText(/Tope diario por fondo/), { target: { value: "201" } });
    fireEvent.change(screen.getByLabelText(/Tope semanal por correo/), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/Espera para reenviar/), { target: { value: "59" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/entre 1 y 200/)).toBeInTheDocument();
    expect(screen.getByText(/entre 1 y 50/)).toBeInTheDocument();
    expect(screen.getByText(/entre 60 y 86400/)).toBeInTheDocument();
    expect(posts("manage-plans")).toHaveLength(0);
  });

  it("doble clic en Guardar dentro del mismo act envía una sola vez", async () => {
    let release: (r: Response) => void = () => undefined;
    routes = (url, method) => (method === "POST" ? new Promise<Response>((r) => (release = r)) : undefined);
    wrap(<InvitationSettingsCard />);
    fireEvent.click(screen.getByRole("button", { name: "Editar ajustes de invitación" }));
    fill();
    const save = screen.getByRole("button", { name: "Guardar" });
    act(() => {
      fireEvent.click(save);
      fireEvent.click(save);
    });
    expect(posts("manage-plans")).toHaveLength(1);
    await act(async () => release(json({ ok: true })));
  });
});

describe("Admin: cupo de IA de startups cubiertas (Premium)", () => {
  it("sin valor inicial dice 'Sin cargar' y guarda un entero con set_plan_definition", async () => {
    wrap(<AiCreditsPlansCard />);
    expect(await screen.findByText(/Tope de consultas de IA de startups cubiertas por un fondo/)).toBeInTheDocument();
    expect(screen.getByText("Sin cargar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cargar el tope de consultas de IA de startups cubiertas" }));
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "50" } });
    reason("Cupo inicial del piloto");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts("manage-plans")).toHaveLength(1));
    expect(posts("manage-plans")[0].body).toEqual({ action: "set_plan_definition", definition: "premium", ai_credits_monthly_fund_covered: 50, reason: "Cupo inicial del piloto" });
  });

  it("vacío o no entero no se envía", async () => {
    wrap(<AiCreditsPlansCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Cargar el tope de consultas de IA de startups cubiertas" }));
    reason("Cupo inicial del piloto");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/número entero/)).toBeInTheDocument();
    expect(posts("manage-plans")).toHaveLength(0);
  });

  it("covered_not_lower y covered_required (409) tienen texto claro", async () => {
    routes = (url, method) => (method === "POST" && url.includes("manage-plans") ? json({ code: "covered_not_lower" }, 409) : undefined);
    wrap(<AiCreditsPlansCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Cargar el tope de consultas de IA de startups cubiertas" }));
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "900" } });
    reason("Cupo inicial del piloto");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/menor que el tope mensual de IA del plan Premium/);
    routes = (url, method) => (method === "POST" && url.includes("manage-plans") ? json({ code: "covered_required" }, 409) : undefined);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/fondos Premium con invitaciones activas/));
  });

  it("doble clic en Guardar dentro del mismo act envía una sola vez", async () => {
    let release: (r: Response) => void = () => undefined;
    routes = (url, method) => (method === "POST" ? new Promise<Response>((r) => (release = r)) : undefined);
    wrap(<AiCreditsPlansCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Cargar el tope de consultas de IA de startups cubiertas" }));
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "50" } });
    reason("Cupo inicial del piloto");
    const save = screen.getByRole("button", { name: "Guardar" });
    act(() => {
      fireEvent.click(save);
      fireEvent.click(save);
    });
    expect(posts("manage-plans")).toHaveLength(1);
    await act(async () => release(json({ ok: true })));
  });
});
