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
  timezoneLabel: (z: string) => z.split("/").pop()!.replace(/_/g, " "),
  TimezoneCombobox: ({ value }: { value: string | null }) => <div data-testid="tz">{value}</div>,
}));

const save = vi.fn();
const complete = { name: "Acme", industry: "Fintech", stage: "seed", business_model: "saas", cohort_number: null, cohort_year: null };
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
  it("el paso vive en la URL: recargar en ?step=2 conserva el paso 2", () => {
    renderAt("/onboarding?step=2");
    expect(screen.getByText("Paso 2 de 3")).toBeInTheDocument();
  });

  it("Atrás vuelve al paso anterior", () => {
    renderAt("/onboarding?step=2");
    fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/onboarding");
  });

  it("sugiere huso del navegador y formato con vista previa, y no guarda hasta confirmar el formato", async () => {
    renderAt("/onboarding?step=2");
    expect(screen.getByTestId("tz").textContent).toBe("America/Argentina/Buenos_Aires");
    expect(screen.getByText(/lo más probable es 1\.234,56/)).toBeInTheDocument();
    const guardar = screen.getByRole("button", { name: "Guardar y seguir" });
    expect(guardar).toBeDisabled();
    expect(screen.getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    expect(guardar).toBeEnabled();
    fireEvent.click(guardar);
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ timezone: "America/Argentina/Buenos_Aires", number_format: "es" })
    );
    await waitFor(() => expect(screen.getByText("Paso 3 de 3")).toBeInTheDocument());
  });

  it("sin moneda inequívoca no prefija ninguna", () => {
    mockZone("America/Panama");
    renderAt("/onboarding?step=2");
    expect(screen.getByRole("combobox", { name: /^Moneda base:/ })).toHaveAccessibleName("Moneda base: sin elegir");
  });

  it("la moneda empieza sin elegir aunque el huso la sugiera, y no se envía base_currency", async () => {
    renderAt("/onboarding?step=2");
    expect(screen.getByRole("combobox", { name: /^Moneda base:/ })).toHaveAccessibleName("Moneda base: sin elegir");
    expect(screen.getByText("Se propone al cargar valores de dinero. Puedes elegir otra en cada valor.")).toBeInTheDocument();
    expect(screen.queryByText(/Sugerida por tu huso horario/)).toBeNull();
    expect(screen.getByText("Lo detectó tu navegador. Cámbialo si estás de viaje.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).not.toHaveProperty("base_currency");
  });

  it("mientras guarda, los controles quedan deshabilitados y no se ofrece 'Cámbialo si estás de viaje'", () => {
    settingsHook.v = { ...settingsHook.v, isSaving: true };
    renderAt("/onboarding?step=2");
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: /^Moneda base:/ })).toBeDisabled();
    expect(screen.queryByText(/Cámbialo si estás de viaje/)).toBeNull();
  });

  it("el motivo del botón va debajo y ligado a él", () => {
    renderAt("/onboarding?step=2");
    expect(screen.getByRole("button", { name: "Guardar y seguir" })).toHaveAccessibleDescription("Confirma el formato de números para guardar.");
  });

  it("con un huso guardado distinto del detectado no se dice 'Cámbialo si estás de viaje'", () => {
    settingsHook.v = { ...settingsHook.v, settings: { ...noSettings, timezone: "America/Mexico_City", missing: ["number_format", "base_currency"] } };
    renderAt("/onboarding?step=2");
    expect(screen.queryByText(/Cámbialo si estás de viaje/)).toBeNull();
  });

  it("un 403 plan_read_only al guardar no dice 'Solo el dueño'; sin ese code sí lo dice el servidor", async () => {
    save.mockRejectedValueOnce(Object.assign(new Error("Tu startup está en solo lectura."), { status: 403, code: "plan_read_only" }));
    renderAt("/onboarding?step=2");
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu startup está en solo lectura.");
    expect(screen.queryByText(/Solo el dueño/)).toBeNull();
  });

  it("el formato es un grupo de radio con flechas y la detectada lleva Sugerido sin estar marcada", async () => {
    renderAt("/onboarding?step=2");
    const es = screen.getByRole("radio", { name: /1\.234,56/ });
    expect(es).toHaveAccessibleName(/Sugerido/);
    expect(es).toHaveAttribute("aria-checked", "false");
    es.focus();
    fireEvent.keyDown(es, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("radio", { name: /1,234\.56/ })).toHaveAttribute("aria-checked", "true"));
  });

  it("la moneda ya guardada se muestra y manda sobre la sugerencia", () => {
    settingsHook.v = { ...settingsHook.v, settings: { ...noSettings, base_currency: "EUR", missing: ["timezone", "number_format"] } };
    renderAt("/onboarding?step=2");
    expect(screen.getByRole("combobox", { name: /^Moneda base:/ })).toHaveAccessibleName(/Euro|EUR/);
  });

  it("un error al guardar se muestra y deja reintentar", async () => {
    save.mockRejectedValueOnce(Object.assign(new Error("TEXTO_CRUDO_DEL_SERVIDOR"), { status: 400, field: "number_format" }));
    renderAt("/onboarding?step=2");
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El formato de números no es válido.");
    expect(screen.queryByText(/TEXTO_CRUDO_DEL_SERVIDOR/)).toBeNull();
    expect(screen.getByRole("button", { name: "Guardar y seguir" })).toBeEnabled();
  });

  it("Completar después no deja callejón: lleva al Dashboard y no se vuelve a forzar", () => {
    renderAt("/onboarding?step=2");
    fireEvent.click(screen.getByRole("button", { name: "Completar después" }));
    expect(screen.getByText("dashboard")).toBeInTheDocument();
    expect(localStorage.getItem("cv_onboarding_skipped:c1")).toBe("1");
  });

  it("el paso 3 ofrece cargar el primer dato y armar un reporte", () => {
    renderAt("/onboarding?step=3");
    expect(screen.getByRole("link", { name: "Cargar mi primer dato" }).getAttribute("href")).toBe("/metrics?tab=explorer");
    expect(screen.getByRole("link", { name: "Armar mi primer reporte" }).getAttribute("href")).toBe("/reporting");
  });

  it("un dueño con el perfil y la configuración completos no vuelve a verlo", async () => {
    startupHook.v = { startup: { ...complete }, loading: false };
    settingsHook.v = { ...settingsHook.v, settings: { ...noSettings, configured: true, missing: [] } };
    renderAt("/onboarding");
    expect(await screen.findByText("dashboard")).toBeInTheDocument();
  });

  it("sin ?step=, con el perfil completo salta el paso 1 y cae en el 2", async () => {
    startupHook.v = { startup: { ...complete }, loading: false };
    renderAt("/onboarding");
    expect(await screen.findByText("Paso 2 de 3")).toBeInTheDocument();
  });

  it("sin ?step=, con el perfil incompleto empieza en el paso 1", async () => {
    renderAt("/onboarding");
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("con ?step=1 se respeta aunque el perfil esté completo (retomar)", () => {
    startupHook.v = { startup: { ...complete }, loading: false };
    renderAt("/onboarding?step=1");
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("paso 1: título con el nombre de la startup y pide etapa y modelo cuando faltan", () => {
    renderAt("/onboarding?step=1");
    expect(screen.getByRole("heading", { name: "Completa el perfil de Acme" })).toBeInTheDocument();
    expect(screen.getByLabelText("Etapa")).toBeInTheDocument();
    expect(screen.getByLabelText("Modelo de negocio")).toBeInTheDocument();
  });

  it("paso 1: no pide la etapa ni el modelo que ya tiene", () => {
    startupHook.v = { startup: { ...complete, stage: "seed", business_model: null }, loading: false };
    renderAt("/onboarding?step=1");
    expect(screen.queryByLabelText("Etapa")).toBeNull();
    expect(screen.getByLabelText("Modelo de negocio")).toBeInTheDocument();
  });

  it("paso 1: guarda etapa y modelo con el PATCH del dueño y sigue al paso 2", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    renderAt("/onboarding?step=1");
    fireEvent.change(screen.getByLabelText("Etapa"), { target: { value: "seed" } });
    fireEvent.change(screen.getByLabelText("Modelo de negocio"), { target: { value: "saas" } });
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => expect(screen.getByText("Paso 2 de 3")).toBeInTheDocument());
    const patch = fetchMock.mock.calls.find(([url, init]) => String(url).includes("manage-companies") && init?.method === "PATCH");
    expect(JSON.parse(patch![1].body)).toMatchObject({ company_id: "c1", name: "Acme", stage: "seed", business_model: "saas" });
  });

  it("paso 1: sin elegir etapa ni modelo no los manda (no bloquea el uso)", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    renderAt("/onboarding?step=1");
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => expect(screen.getByText("Paso 2 de 3")).toBeInTheDocument());
    const patch = fetchMock.mock.calls.find(([url, init]) => String(url).includes("manage-companies") && init?.method === "PATCH");
    expect(JSON.parse(patch![1].body)).not.toHaveProperty("stage");
    expect(JSON.parse(patch![1].body)).not.toHaveProperty("business_model");
  });

  it("un miembro (no dueño) no pasa por el alta del dueño", () => {
    auth.v = { ...auth.v, is_owner: false };
    renderAt("/onboarding?step=2");
    expect(screen.getByText("dashboard")).toBeInTheDocument();
  });

  it("un investor no pasa por el alta del dueño", () => {
    auth.v = { ...auth.v, role: "investor", isOrgViewer: true, company_id: null };
    renderAt("/onboarding");
    expect(screen.getByText("portfolio")).toBeInTheDocument();
  });

  it("sin startup no hay alta por autoservicio: lleva a la pantalla sin organización y no llama al backend", () => {
    auth.v = { ...auth.v, company_id: null };
    settingsHook.v = { ...settingsHook.v, settings: null };
    startupHook.v = { startup: null, loading: false };
    renderAt("/onboarding");
    expect(screen.getByText("dashboard")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
