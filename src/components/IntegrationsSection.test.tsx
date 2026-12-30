import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { IntegrationsSection } from "./IntegrationsSection";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ company_id: "c1", role: "user" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const fetchMock = vi.fn();

const renderIt = () =>
  render(
    <MemoryRouter>
      <IntegrationsSection />
    </MemoryRouter>,
  );

describe("IntegrationsSection", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ accounts: [], source_enabled: true }) });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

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
    expect(screen.getByTestId("where").textContent).toBe("/metrics?tab=sources&connect=1");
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

  it("ya no ofrece una tarjeta de Claude ni un correo de activación: la conexión vive en Conexiones de IA", async () => {
    const { container } = renderIt();
    await screen.findByText("Google Sheets");
    expect(screen.queryByText("Claude")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Conectar con Claude|Ver Premium/ })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Estamos preparando|en preparación|La activamos contigo/);
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it("sin planillas no consulta cuentas de Google", () => {
    render(
      <MemoryRouter>
        <IntegrationsSection showSheets={false} />
      </MemoryRouter>,
    );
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
