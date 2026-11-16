import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OwnerOnboarding } from "@/components/onboarding/OwnerOnboarding";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const settingsHook = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const startupHook = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const refreshSession = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => settingsHook.v }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => startupHook.v }));
vi.mock("@/components/settings/TimezoneCombobox", () => ({
  TimezoneCombobox: ({ value }: { value: string | null }) => <div data-testid="tz">{value}</div>,
}));

const save = vi.fn();
const noSettings = { configured: false, number_format: null, timezone: null, base_currency: null, missing: ["timezone", "number_format", "base_currency"] };

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <Routes>
          <Route path="/onboarding" element={<OwnerOnboarding />} />
          <Route path="/dashboard" element={<div>dashboard</div>} />
          <Route path="/portfolio" element={<div>portfolio</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

const fetchMock = vi.fn();
function mockZone(timeZone: string) {
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({ resolvedOptions: () => ({ timeZone }) }) as unknown as Intl.DateTimeFormat);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  mockZone("America/Argentina/Buenos_Aires");
  Object.defineProperty(navigator, "language", { value: "es-AR", configurable: true });
  auth.v = {
    user: { id: "u1" },
    loading: false,
    role: "user",
    isOrgViewer: false,
    isAdmin: false,
    company_id: "c1",
    is_owner: true,
    full_name: "Ana",
    user_id: "u1",
    email: "a@b.c",
    refreshSession,
  };
  startupHook.v = { startup: { name: "Acme", industry: null, cohort_number: null, cohort_year: null }, loading: false };
  settingsHook.v = { settings: noSettings, isLoading: false, error: null, refetch: vi.fn(), save, isSaving: false, canEdit: true };
  save.mockResolvedValue({});
});

describe("OwnerOnboarding", () => {
  it("el paso vive en la URL: recargar en ?paso=2 conserva el paso 2", () => {
    renderAt("/onboarding?paso=2");
    expect(screen.getByText("Paso 2 de 3")).toBeInTheDocument();
  });

  it("Atrás vuelve al paso anterior", () => {
    renderAt("/onboarding?paso=2");
    fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/onboarding");
  });

  it("sugiere huso del navegador y formato con vista previa, y no guarda hasta confirmar el formato", async () => {
    renderAt("/onboarding?paso=2");
    expect(screen.getByTestId("tz").textContent).toBe("America/Argentina/Buenos_Aires");
    expect(screen.getByText(/lo más probable es 1\.234,56/)).toBeInTheDocument();
    const guardar = screen.getByRole("button", { name: "Guardar y seguir" });
    expect(guardar).toBeDisabled();
    expect(screen.getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    expect(guardar).toBeEnabled();
    fireEvent.click(guardar);
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ timezone: "America/Argentina/Buenos_Aires", number_format: "es", base_currency: "ARS" })
    );
    await waitFor(() => expect(screen.getByText("Paso 3 de 3")).toBeInTheDocument());
  });

  it("sin moneda inequívoca no prefija ninguna", () => {
    mockZone("America/Panama");
    renderAt("/onboarding?paso=2");
    expect(screen.getByRole("combobox", { name: /^Moneda base:/ })).toHaveAccessibleName("Moneda base: sin elegir");
  });

  it("un error al guardar se muestra y deja reintentar", async () => {
    save.mockRejectedValueOnce(new Error("El formato de números no es válido."));
    renderAt("/onboarding?paso=2");
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El formato de números no es válido.");
    expect(screen.getByRole("button", { name: "Guardar y seguir" })).toBeEnabled();
  });

  it("Completar después no deja callejón: lleva al Dashboard y no se vuelve a forzar", () => {
    renderAt("/onboarding?paso=2");
    fireEvent.click(screen.getByRole("button", { name: "Completar después" }));
    expect(screen.getByText("dashboard")).toBeInTheDocument();
    expect(localStorage.getItem("cv_onboarding_skipped:c1")).toBe("1");
  });

  it("el paso 3 ofrece cargar el primer dato y armar un reporte", () => {
    renderAt("/onboarding?paso=3");
    expect(screen.getByRole("link", { name: "Cargar mi primer dato" }).getAttribute("href")).toBe("/metrics?tab=explorer");
    expect(screen.getByRole("link", { name: "Armar mi primer reporte" }).getAttribute("href")).toBe("/reporting");
  });

  it("un dueño con la configuración completa no vuelve a verlo", () => {
    settingsHook.v = { ...settingsHook.v, settings: { ...noSettings, configured: true, missing: [] } };
    renderAt("/onboarding");
    expect(screen.getByText("dashboard")).toBeInTheDocument();
  });

  it("un miembro (no dueño) no pasa por el alta del dueño", () => {
    auth.v = { ...auth.v, is_owner: false };
    renderAt("/onboarding?paso=2");
    expect(screen.getByText("dashboard")).toBeInTheDocument();
  });

  it("un investor no pasa por el alta del dueño", () => {
    auth.v = { ...auth.v, role: "investor", isOrgViewer: true, company_id: null };
    renderAt("/onboarding");
    expect(screen.getByText("portfolio")).toBeInTheDocument();
  });

  it("sin startup: si falla guardar el nombre lo muestra y no crea; al reintentar crea con el perfil y sigue al paso 2", async () => {
    auth.v = { ...auth.v, company_id: null, full_name: null };
    settingsHook.v = { ...settingsHook.v, settings: null };
    startupHook.v = { startup: null, loading: false };
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    renderAt("/onboarding");
    fireEvent.change(screen.getByLabelText(/Tu nombre/), { target: { value: "Ana Paz" } });
    fireEvent.change(screen.getByLabelText("Nombre de la startup"), { target: { value: "Acme" } });
    fireEvent.change(screen.getByLabelText("Industria"), { target: { value: "Fintech" } });
    fireEvent.change(screen.getByLabelText("Etapa"), { target: { value: "seed" } });
    fireEvent.change(screen.getByLabelText("Modelo de negocio"), { target: { value: "saas" } });
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar tu nombre");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ company_id: "c9" }), { status: 201 }));
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => expect(refreshSession).toHaveBeenCalled());
    const create = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(create).toMatchObject({ action: "create_own_with_profile", name: "Acme", industry: "Fintech", stage: "seed", business_model: "saas", cohort_number: null });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toContain("paso=2"));
  });

  it("sin startup, una URL con ?paso=2 vuelve al paso 1", async () => {
    auth.v = { ...auth.v, company_id: null };
    settingsHook.v = { ...settingsHook.v, settings: null };
    startupHook.v = { startup: null, loading: false };
    renderAt("/onboarding?paso=2");
    await waitFor(() => expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument());
  });
});
