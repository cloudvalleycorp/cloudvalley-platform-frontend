import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { IntegrationsSection } from "./IntegrationsSection";

const auth = vi.hoisted(() => ({ role: "user" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ company_id: "c1", role: auth.role, company_name: "Startup Uno", fund_name: "Fondo Uno" }) }));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ track }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const supabase = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: supabase.invoke } } }));

const fetchMock = vi.fn();

const renderIt = () =>
  render(
    <MemoryRouter>
      <IntegrationsSection />
    </MemoryRouter>,
  );

describe("IntegrationsSection", () => {
  beforeEach(() => {
    supabase.invoke.mockReset();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ accounts: [], source_enabled: true }) });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("no invoca la integración de Supabase al abrir Configuración (origen del toast 'Failed to send a request to the Edge Function')", async () => {
    renderIt();
    await screen.findByText("Google Sheets");
    expect(supabase.invoke).not.toHaveBeenCalled();
  });

  it("no ofrece Stripe ni Mercury hasta que operen", async () => {
    renderIt();
    await screen.findByText("Google Sheets");
    expect(screen.queryByText(/Stripe/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mercury/)).not.toBeInTheDocument();
  });

  it("sin cuentas conectadas no muestra el enlace a Fuentes", async () => {
    renderIt();
    expect(await screen.findByText("Google Sheets")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Conectar una planilla/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gestiona tus hojas conectadas en Fuentes/ })).not.toBeInTheDocument();
  });

  it("sin plan premium muestra el aviso en lugar de conectar", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ accounts: [], source_enabled: false, code: "ai_feature_locked" }) });
    renderIt();
    expect(await screen.findByText("Esta función es parte de Premium.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Conectar una planilla/ })).not.toBeInTheDocument();
  });

  it("'Conectar una planilla' lleva a Fuentes de datos con la puerta abierta", async () => {
    const Where = () => <div data-testid="where">{useLocation().pathname + useLocation().search}</div>;
    render(
      <MemoryRouter>
        <IntegrationsSection />
        <Where />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Conectar una planilla/ }));
    expect(screen.getByTestId("where").textContent).toBe("/metrics?tab=sources&conectar=1");
  });

  it("con una cuenta conectada apunta a Fuentes", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ accounts: [{ account_id: "a1", google_account_email: "a@x.com", reconnect_required: false }], source_enabled: true }),
    });
    renderIt();
    expect(await screen.findByRole("button", { name: /Gestiona tus hojas conectadas en Fuentes/ })).toBeInTheDocument();
  });

  it("si falla la lectura de cuentas de Google lo dice con voseo y permite reintentar", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    renderIt();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/No pudimos consultar tus cuentas de Google/);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ accounts: [], source_enabled: true }) });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("'Conectar con Claude' abre un correo al equipo y registra el interés, sin simular una conexión", async () => {
    renderIt();
    const enlace = await screen.findByRole("link", { name: "Conectar con Claude" });
    expect(enlace).toHaveAttribute("href", "mailto:team@cloudvalley.vc?subject=Conectar%20con%20Claude%3A%20Startup%20Uno");
    expect(enlace).toHaveAccessibleDescription("La activamos contigo cuando esté lista. Se abre un correo a team@cloudvalley.vc.");
    expect(enlace.querySelector("img")).toBeNull();
    enlace.addEventListener("click", (e) => e.preventDefault()); // jsdom no navega a mailto
    fireEvent.click(enlace);
    expect(track).toHaveBeenCalledWith("claude_connect_clicked");
    expect(screen.queryByText(/Conectado/)).not.toBeInTheDocument();
  });

  it("la tarjeta de Claude aparece aunque la lectura de Google todavía no haya terminado", () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderIt();
    expect(screen.getByRole("link", { name: "Conectar con Claude" })).toBeInTheDocument();
    expect(screen.getByText("Google Sheets")).toBeInTheDocument();
  });

  it("sin acceso a Claude (founder sin Premium) no muestra la tarjeta", async () => {
    render(
      <MemoryRouter>
        <IntegrationsSection claude="hidden" />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Google Sheets")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Conectar con Claude" })).not.toBeInTheDocument();
  });

  it("sin Premium la tarjeta se ve bloqueada: el dueño puede ir a Tu plan y no hay botón de conectar", () => {
    render(
      <MemoryRouter>
        <IntegrationsSection showSheets={false} claude="locked" isOwner />
      </MemoryRouter>,
    );
    expect(screen.getByText("Claude")).toBeInTheDocument();
    expect(screen.getByText("Premium")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver Premium" })).toHaveAttribute("href", "/plan");
    expect(screen.queryByRole("link", { name: "Conectar con Claude" })).not.toBeInTheDocument();
  });

  it("sin Premium el miembro ve la tarjeta bloqueada y sabe que el plan lo gestiona el dueño", () => {
    render(
      <MemoryRouter>
        <IntegrationsSection showSheets={false} claude="locked" isOwner={false} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/El plan lo gestiona el dueño de tu startup/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Ver Premium|Conectar con Claude/ })).not.toBeInTheDocument();
  });

  it("sin planillas (investor o miembro) muestra solo Claude y no consulta cuentas de Google", async () => {
    render(
      <MemoryRouter>
        <IntegrationsSection showSheets={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: "Conectar con Claude" })).toBeInTheDocument();
    expect(screen.queryByText("Google Sheets")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("el texto de Claude depende del rol y dice que está en preparación", async () => {
    renderIt();
    expect(await screen.findByText("Estamos preparando la conexión para consultar y cargar tus métricas desde Claude.")).toBeInTheDocument();
    expect(screen.queryByText(/mismos permisos/)).not.toBeInTheDocument();
  });

  it("al investor le habla de su portfolio", async () => {
    auth.role = "investor";
    render(
      <MemoryRouter>
        <IntegrationsSection showSheets={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Estamos preparando la conexión para consultar desde Claude lo que las startups comparten con tu fondo.")).toBeInTheDocument();
    auth.role = "user";
  });

  it("lo que ya funciona va primero: Google Sheets antes que Claude", async () => {
    renderIt();
    const sheets = await screen.findByText("Google Sheets");
    const claude = screen.getByText("Claude");
    expect(sheets.compareDocumentPosition(claude) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Conecta tus herramientas con CloudValley.")).toBeInTheDocument();
  });

  it("el texto no usa guiones largos ni jerga en inglés de error", async () => {
    const { container } = renderIt();
    await screen.findByText("Google Sheets");
    expect(container.textContent).not.toContain("—");
    expect(container.textContent).not.toMatch(/Edge Function|Failed to send/);
  });
});
