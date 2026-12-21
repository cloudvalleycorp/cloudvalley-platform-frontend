import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CompleteSettingsCard } from "@/components/dashboard/CompleteSettingsCard";
import { OnboardingRedirect } from "@/components/dashboard/OnboardingRedirect";
import { Route, Routes } from "react-router-dom";

const hook = vi.hoisted(() => ({ settings: null as unknown, isLoading: false, error: null as unknown, refetch: vi.fn(), save: vi.fn(), isSaving: false }));
const ro = vi.hoisted(() => ({ readOnly: false, explanation: null as string | null }));
const toastMock = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ro }));
vi.mock("@/components/settings/TimezoneCombobox", () => ({
  timezoneLabel: (z: string) => z.split("/").pop()!.replace(/_/g, " "),
  TimezoneCombobox: ({ id, value, onChange }: { id: string; value: string | null; onChange: (z: string) => void }) => (
    <select id={id} aria-label="Huso horario" value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">Elige un huso horario</option>
      <option value="America/Argentina/Buenos_Aires">Buenos Aires</option>
      <option value="America/Mexico_City">Ciudad de México</option>
    </select>
  ),
}));
vi.mock("@/components/settings/CurrencyCombobox", () => ({
  CurrencyCombobox: ({ id, value, suggested, onChange, placeholder, disabled }: { id: string; value: string | null; suggested: string | null; onChange: (c: string) => void; placeholder: string; disabled?: boolean }) => (
    <select id={id} aria-label="Moneda base" disabled={disabled} data-suggested={suggested ?? ""} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      <option value="ARS">ARS</option>
      <option value="MXN">MXN</option>
    </select>
  ),
}));
const startupHook = vi.hoisted(() => ({ startup: null as unknown, loading: false }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => hook }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => startupHook }));

const settings = (missing: string[]) => ({ configured: missing.length < 3, number_format: null, timezone: null, base_currency: null, missing });
const renderCard = (isOwner = true) =>
  render(
    <MemoryRouter>
      <CompleteSettingsCard isOwner={isOwner} />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  hook.settings = settings(["timezone", "number_format", "base_currency"]);
  hook.isLoading = false;
  hook.error = null;
  hook.isSaving = false;
  hook.save.mockReset();
  hook.save.mockResolvedValue({});
  toastMock.success.mockReset();
  ro.readOnly = false;
  ro.explanation = null;
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({ resolvedOptions: () => ({ timeZone: "America/Argentina/Buenos_Aires" }) }) as unknown as Intl.DateTimeFormat);
  Object.defineProperty(navigator, "language", { value: "es-AR", configurable: true });
  startupHook.startup = { industry: "Fintech", stage: "seed", business_model: "saas" };
  startupHook.loading = false;
});

describe("CompleteSettingsCard: etapa y modelo (spec 6.12)", () => {
  it("si faltan etapa o modelo, lo nombra y abre el paso 1", () => {
    startupHook.startup = { industry: "Fintech", stage: null, business_model: null };
    renderCard();
    expect(screen.getByText("Falta tu etapa y modelo de negocio.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Completar perfil" }).getAttribute("href")).toContain("/onboarding?paso=1");
    // Etapa y modelo no entran en Confirmar: el POST sigue siendo solo regional.
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  });

  it("aparece aunque la configuración regional esté completa, y desaparece con todo completo", () => {
    startupHook.startup = { industry: "Fintech", stage: "seed", business_model: null };
    hook.settings = settings([]);
    const { unmount } = renderCard();
    expect(screen.getByText("Falta tu etapa y modelo de negocio.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
    unmount();
    startupHook.startup = { industry: "Fintech", stage: "seed", business_model: "saas" };
    renderCard();
    expect(screen.queryByRole("link", { name: "Completar perfil" })).toBeNull();
  });

  it("un miembro no la ve", () => {
    startupHook.startup = { industry: "Fintech", stage: null, business_model: null };
    renderCard(false);
    expect(screen.queryByRole("link", { name: "Completar perfil" })).toBeNull();
  });
});

describe("CompleteSettingsCard", () => {
  it("con los tres faltantes: controles, formato sin marcar con Sugerido, moneda vacía y Confirmar deshabilitado hasta elegir los tres", async () => {
    renderCard();
    expect(screen.getByText("Confirma cómo se leen tus cifras")).toBeInTheDocument();
    expect(screen.getByText("Lo propone tu navegador. Puedes cambiarlo después en Ajustes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar" })).toHaveAccessibleDescription("Elige cómo escribes los números para confirmar.");
    expect(screen.getByText("Lo detectó tu navegador. Cámbialo si estás de viaje.")).toBeInTheDocument();
    const radios = screen.getAllByRole("radio");
    expect(radios.every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect(screen.getByRole("radio", { name: /1\.234,56/ })).toHaveAccessibleName(/Sugerido/);
    expect(screen.getByRole("radio", { name: /1,234\.56/ })).not.toHaveAccessibleName(/Sugerido/);
    expect(screen.getByLabelText("Moneda base")).toHaveValue("");
    expect(screen.getByLabelText("Moneda base")).toHaveAttribute("data-suggested", "ARS");
    expect(screen.getByText("Se propone al cargar valores de dinero. Puedes elegir otra en cada valor.")).toBeInTheDocument();
    const confirmar = screen.getByRole("button", { name: "Confirmar" });
    expect(confirmar).toBeDisabled();
    expect(screen.getByText("Elige cómo escribes los números para confirmar.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    expect(screen.getByText("Elige tu moneda base para confirmar.")).toBeInTheDocument();
    expect(confirmar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Moneda base"), { target: { value: "ARS" } });
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(hook.save).toHaveBeenCalledWith({ timezone: "America/Argentina/Buenos_Aires", number_format: "es", base_currency: "ARS" })
    );
    expect(toastMock.success).toHaveBeenCalledWith("Configuración guardada.");
  });

  it("la moneda sugerida se calcula con el huso elegido en la tarjeta", () => {
    renderCard();
    fireEvent.change(screen.getByLabelText("Huso horario"), { target: { value: "America/Mexico_City" } });
    expect(screen.getByLabelText("Moneda base")).toHaveAttribute("data-suggested", "MXN");
  });

  it("sin huso detectado queda vacío y se exige", () => {
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({ resolvedOptions: () => ({ timeZone: "" }) }) as unknown as Intl.DateTimeFormat);
    renderCard();
    expect(screen.getByLabelText("Huso horario")).toHaveValue("");
    // El orden del requisito sigue el visual: formato, huso, moneda.
    expect(screen.getByText("Elige cómo escribes los números para confirmar.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    expect(screen.getByText("Elige tu huso horario para confirmar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    expect(screen.queryByText(/Cámbialo si estás de viaje/)).toBeNull();
  });

  it("sin nada detectado la introducción no atribuye nada al navegador", () => {
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({ resolvedOptions: () => ({ timeZone: "" }) }) as unknown as Intl.DateTimeFormat);
    Object.defineProperty(navigator, "language", { value: "de-CH", configurable: true });
    renderCard();
    expect(screen.getByText("Puedes cambiarlo después en Ajustes.")).toBeInTheDocument();
    expect(screen.queryByText(/Lo propone tu navegador/)).toBeNull();
  });

  it("el selector de formato es un grupo de radio: las flechas mueven la selección y Tab entra y sale del grupo", async () => {
    renderCard();
    const es = screen.getByRole("radio", { name: /1\.234,56/ });
    const en = screen.getByRole("radio", { name: /1,234\.56/ });
    expect(screen.getByRole("radiogroup", { name: "Formato de números" })).toBeInTheDocument();
    es.focus();
    fireEvent.keyDown(es, { key: "ArrowRight" });
    await waitFor(() => expect(en).toHaveAttribute("aria-checked", "true"));
    expect(es).toHaveAttribute("aria-checked", "false");
    // Con una opción elegida, solo ella es parada de Tab.
    expect(en).toHaveAttribute("tabindex", "0");
    expect(es).toHaveAttribute("tabindex", "-1");
  });

  it("un 403 plan_read_only no dice que no eres el dueño: sin alerta con la explicación de solo lectura", async () => {
    ro.readOnly = true;
    ro.explanation = "Tu startup está en solo lectura. Explicación.";
    hook.settings = { ...settings(["base_currency"]), configured: true, timezone: "UTC", number_format: "es" };
    hook.save.mockRejectedValue(Object.assign(new Error("x"), { status: 403, code: "plan_read_only" }));
    renderCard();
    ro.readOnly = false;
    fireEvent.change(screen.getByLabelText("Moneda base"), { target: { value: "ARS" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(hook.save).toHaveBeenCalled());
    expect(screen.queryByText("Solo el dueño de la startup puede cambiar esta configuración.")).toBeNull();
  });

  it("sin formato deducible del navegador lo dice y no marca ninguno como Sugerido", () => {
    Object.defineProperty(navigator, "language", { value: "de-CH", configurable: true });
    renderCard();
    expect(screen.getByText("No pudimos deducirlo de tu navegador. Elige cómo escribes los números.")).toBeInTheDocument();
    expect(screen.queryByText(/Sugerido/)).toBeNull();
  });

  it("con solo la moneda faltante: título propio, sin hablar del navegador y el POST lleva solo la moneda", async () => {
    hook.settings = { ...settings(["base_currency"]), configured: true, timezone: "America/Mexico_City", number_format: "es" };
    renderCard();
    expect(screen.getByText("Falta tu moneda base")).toBeInTheDocument();
    expect(screen.queryByText(/navegador/)).toBeNull();
    expect(screen.queryByLabelText("Huso horario")).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByLabelText("Moneda base")).toHaveAttribute("data-suggested", "MXN");
    expect(screen.queryByText(/Ningún valor que ya cargaste/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Moneda base"), { target: { value: "ARS" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(hook.save).toHaveBeenCalledWith({ base_currency: "ARS" }));
  });

  it("un error al guardar avisa y conserva lo elegido", async () => {
    hook.save.mockRejectedValue(Object.assign(new Error("red"), { status: null }));
    renderCard();
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    fireEvent.change(screen.getByLabelText("Moneda base"), { target: { value: "MXN" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar la configuración. Prueba de nuevo.");
    expect(screen.getByRole("radio", { name: /1,234\.56/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Moneda base")).toHaveValue("MXN");
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it("403 y 400 de huso tienen su mensaje", async () => {
    hook.save.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 403 }));
    renderCard();
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    fireEvent.change(screen.getByLabelText("Moneda base"), { target: { value: "MXN" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo el dueño de la startup puede cambiar esta configuración.");
    hook.save.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 400, field: "timezone" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("El huso horario no es válido. Elígelo de la lista."));
  });

  it("tras un 403 plan_read_only la alerta se decide al renderizar: con solo lectura visible no hay alerta, sin ella sí hay mensaje", async () => {
    hook.settings = { ...settings(["base_currency"]), configured: true, timezone: "UTC", number_format: "es" };
    hook.save.mockRejectedValue(Object.assign(new Error("x"), { status: 403, code: "plan_read_only" }));
    const view = renderCard();
    fireEvent.change(screen.getByLabelText("Moneda base"), { target: { value: "ARS" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu startup está en solo lectura.");
    // El estado de solo lectura llega después del clic: la alerta desaparece y queda la explicación.
    ro.readOnly = true;
    ro.explanation = "Explicación de solo lectura.";
    view.rerender(
      <MemoryRouter>
        <CompleteSettingsCard isOwner />
      </MemoryRouter>
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Explicación de solo lectura.")).toBeInTheDocument();
  });

  it("un 403 de términos no muestra alerta y la línea de perfil va con el mismo peso que el título", async () => {
    hook.save.mockRejectedValue(Object.assign(new Error("x"), { status: 403, code: "terms_acceptance_required" }));
    startupHook.startup = { industry: "Fintech", stage: null, business_model: "saas" };
    renderCard();
    expect(screen.getByText("Falta tu etapa y modelo de negocio.")).toHaveClass("font-medium");
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    fireEvent.change(screen.getByLabelText("Moneda base"), { target: { value: "MXN" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(hook.save).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("el título sube un nivel (text-md, medium) y corta equilibrado", () => {
    renderCard();
    const cls = screen.getByTestId("cs-title").className;
    expect(cls).toMatch(/text-md/);
    expect(cls).toMatch(/font-medium/);
    expect(cls).toMatch(/text-balance/);
  });

  it("la línea de perfil vive en su propia zona, separada de la zona de Confirmar", () => {
    startupHook.startup = { industry: "Fintech", stage: null, business_model: null };
    renderCard();
    const link = screen.getByRole("link", { name: "Completar perfil" });
    const confirmar = screen.getByRole("button", { name: "Confirmar" });
    expect(link.closest('[data-zone="profile"]')).not.toBeNull();
    expect(link.closest('[data-zone="regional"]')).toBeNull();
    expect(confirmar.closest('[data-zone="regional"]')).not.toBeNull();
    expect(confirmar.closest('[data-zone="profile"]')).toBeNull();
  });

  it("mientras guarda, los controles se deshabilitan y el botón dice Guardando", () => {
    hook.isSaving = true;
    renderCard();
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(screen.getByLabelText("Moneda base")).toBeDisabled();
  });

  it("en solo lectura Confirmar queda deshabilitado con la explicación", () => {
    ro.readOnly = true;
    ro.explanation = "Tu startup está en solo lectura. Para volver a cargar datos, pide un plan al equipo de CloudValley o conéctate con un fondo.";
    renderCard();
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    expect(screen.getByText(ro.explanation)).toBeInTheDocument();
  });

  it("desaparece cuando missing queda vacío", () => {
    hook.settings = settings([]);
    renderCard();
    expect(screen.queryByText("Confirma cómo se leen tus cifras")).not.toBeInTheDocument();
  });

  it("un miembro no la ve", () => {
    renderCard(false);
    expect(screen.queryByText("Confirma cómo se leen tus cifras")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
  });

  it("un fallo de carga se avisa con reintento, no se toma por 'no falta nada'", () => {
    hook.settings = null;
    hook.error = Object.assign(new Error("x"), { status: 500 });
    renderCard();
    expect(screen.getByRole("button", { name: /reintentar/i })).toBeInTheDocument();
  });

  it("no depende de 'Ocultar guía': es una tarjeta aparte", () => {
    localStorage.setItem("cv_first_use_guide_hidden:c1", "1");
    renderCard();
    expect(screen.getByText("Confirma cómo se leen tus cifras")).toBeInTheDocument();
  });
});

describe("OnboardingRedirect", () => {
  const renderRedirect = (isOwner = true) =>
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<OnboardingRedirect companyId="c1" isOwner={isOwner} />} />
          <Route path="/onboarding" element={<div>onboarding</div>} />
        </Routes>
      </MemoryRouter>
    );

  it("startup recién creada sin perfil lleva al onboarding", () => {
    startupHook.startup = { industry: null };
    renderRedirect();
    expect(screen.getByText("onboarding")).toBeInTheDocument();
  });

  it("no fuerza si ya hay perfil, si eligió 'Completar después' o si no es dueño", () => {
    renderRedirect();
    expect(screen.queryByText("onboarding")).not.toBeInTheDocument();
    startupHook.startup = { industry: null };
    localStorage.setItem("cv_onboarding_skipped:c1", "1");
    renderRedirect();
    expect(screen.queryByText("onboarding")).not.toBeInTheDocument();
    localStorage.clear();
    renderRedirect(false);
    expect(screen.queryByText("onboarding")).not.toBeInTheDocument();
  });
});
