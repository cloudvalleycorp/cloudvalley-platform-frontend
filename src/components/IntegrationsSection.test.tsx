import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { IntegrationsSection } from "./IntegrationsSection";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ company_id: "c1" }) }));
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

  it("muestra la tarjeta de Claude con el botón inactivo y 'Disponible pronto', sin enlace a ningún sitio", async () => {
    renderIt();
    const boton = await screen.findByRole("button", { name: /Conectar con Claude/ });
    expect(boton).toBeDisabled();
    expect(screen.getByText(/Disponible pronto/)).toBeInTheDocument();
    const marcas = screen.getAllByTestId("claude-mark");
    expect(marcas.length).toBeGreaterThan(0);
    marcas.forEach((m) => expect(m).toHaveAttribute("aria-hidden", "true"));
    expect(screen.queryByRole("link", { name: /Claude/ })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("claude"))).toBe(false);
  });

  it("la tarjeta de Claude aparece aunque la lectura de Google todavía no haya terminado", () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderIt();
    expect(screen.getByRole("button", { name: /Conectar con Claude/ })).toBeDisabled();
  });

  it("sin planillas (investor o miembro) muestra solo Claude y no consulta cuentas de Google", async () => {
    render(
      <MemoryRouter>
        <IntegrationsSection showSheets={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("button", { name: /Conectar con Claude/ })).toBeDisabled();
    expect(screen.queryByText("Google Sheets")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("el texto no usa guiones largos ni jerga en inglés de error", async () => {
    const { container } = renderIt();
    await screen.findByText("Google Sheets");
    expect(container.textContent).not.toContain("—");
    expect(container.textContent).not.toMatch(/Edge Function|Failed to send/);
  });
});
