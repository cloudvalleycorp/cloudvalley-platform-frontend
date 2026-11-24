import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CompleteSettingsCard } from "@/components/dashboard/CompleteSettingsCard";
import { OnboardingRedirect } from "@/components/dashboard/OnboardingRedirect";
import { Route, Routes } from "react-router-dom";

const hook = vi.hoisted(() => ({ settings: null as unknown, isLoading: false, error: null as unknown, refetch: vi.fn() }));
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
  localStorage.clear();
  hook.settings = settings(["timezone", "number_format", "base_currency"]);
  hook.isLoading = false;
  hook.error = null;
  startupHook.startup = { industry: "Fintech", stage: "seed", business_model: "saas" };
  startupHook.loading = false;
});

describe("CompleteSettingsCard: etapa y modelo (spec 6.12)", () => {
  it("si faltan etapa o modelo, lo nombra y abre el paso 1", () => {
    startupHook.startup = { industry: "Fintech", stage: null, business_model: null };
    renderCard();
    expect(screen.getByText(/Falta: etapa, modelo de negocio, huso horario/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Completar configuración" }).getAttribute("href")).toContain("/onboarding?paso=1");
  });

  it("aparece aunque la configuración regional esté completa, y desaparece con todo completo", () => {
    startupHook.startup = { industry: "Fintech", stage: "seed", business_model: null };
    hook.settings = settings([]);
    const { unmount } = renderCard();
    expect(screen.getByText(/Falta: modelo de negocio\./)).toBeInTheDocument();
    unmount();
    startupHook.startup = { industry: "Fintech", stage: "seed", business_model: "saas" };
    renderCard();
    expect(screen.queryByRole("link", { name: "Completar configuración" })).toBeNull();
  });

  it("un miembro no la ve", () => {
    startupHook.startup = { industry: "Fintech", stage: null, business_model: null };
    renderCard(false);
    expect(screen.queryByRole("link", { name: "Completar configuración" })).toBeNull();
  });
});

describe("CompleteSettingsCard", () => {
  it("el dueño con datos pendientes ve la fila y abre el paso 2 del onboarding", () => {
    renderCard();
    expect(screen.getByText("Completa la configuración de tu startup")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Completar configuración" }).getAttribute("href")).toContain("/onboarding?paso=2");
  });

  it("aparece con configured=true si todavía falta algo, y desaparece cuando missing queda vacío", () => {
    hook.settings = { ...settings(["base_currency"]), configured: true };
    const { unmount } = renderCard();
    expect(screen.getByText(/Falta: moneda base/)).toBeInTheDocument();
    unmount();
    hook.settings = settings([]);
    renderCard();
    expect(screen.queryByText("Completa la configuración de tu startup")).not.toBeInTheDocument();
  });

  it("un miembro no la ve", () => {
    renderCard(false);
    expect(screen.queryByText("Completa la configuración de tu startup")).not.toBeInTheDocument();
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
    expect(screen.getByText("Completa la configuración de tu startup")).toBeInTheDocument();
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
