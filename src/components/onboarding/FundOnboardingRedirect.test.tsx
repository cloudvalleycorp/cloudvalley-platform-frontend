import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { FundOnboardingRedirect } from "@/components/onboarding/FundOnboardingRedirect";
import { dismissFundProfileRow, markFundOnboardingSkipped } from "@/lib/onboardingState";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const profileQuery = vi.hoisted(() => ({ v: {} as Record<string, unknown>, calls: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/lib/fundProfile", async (orig) => ({
  ...(await orig<typeof import("@/lib/fundProfile")>()),
  useMyFundProfile: (enabled: boolean) => {
    profileQuery.calls(enabled);
    return profileQuery.v;
  },
}));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderOverview = () =>
  render(
    <MemoryRouter initialEntries={["/overview"]}>
      <Where />
      <Routes>
        <Route path="/overview" element={<FundOnboardingRedirect />} />
        <Route path="/onboarding" element={<div>onboarding</div>} />
      </Routes>
    </MemoryRouter>,
  );

const incomplete = { data: { name: "Fondo Norte", vertical: null, description: null }, isLoading: false, isError: false };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  auth.v = { role: "investor", fund_id: "f1", is_owner: true };
  profileQuery.v = incomplete;
});

describe("FundOnboardingRedirect", () => {
  it("manda al dueño con el perfil incompleto al onboarding, conservando el destino", () => {
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/onboarding?next=%2Foverview");
  });

  it("no redirige si ya eligió Completar después", () => {
    markFundOnboardingSkipped("f1");
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
  });

  it("no redirige si ya tiene la vertical o la descripción, aunque falte la otra", () => {
    profileQuery.v = { ...incomplete, data: { name: "Fondo Norte", vertical: "fintech", description: null } };
    const first = renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
    first.unmount();
    profileQuery.v = { ...incomplete, data: { name: "Fondo Norte", vertical: null, description: "Invertimos en seed" } };
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
  });

  it("no redirige si descartó la fila del perfil", () => {
    dismissFundProfileRow("f1");
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
  });

  it("no redirige mientras la consulta se está refrescando (caché vieja)", () => {
    profileQuery.v = { ...incomplete, isFetching: true };
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
  });

  it("no redirige con el perfil completo", () => {
    profileQuery.v = { ...incomplete, data: { name: "Fondo Norte", vertical: "fintech", description: "Invertimos en seed" } };
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
  });

  it("un miembro que no es dueño no redirige ni consulta el perfil", () => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: false };
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
    expect(profileQuery.calls).not.toHaveBeenCalled();
  });

  it("otros roles no redirigen ni consultan el perfil", () => {
    auth.v = { role: "user", fund_id: null, is_owner: true };
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
    expect(profileQuery.calls).not.toHaveBeenCalled();
  });

  it("no redirige mientras carga ni si el perfil falla", () => {
    profileQuery.v = { data: undefined, isLoading: true, isError: false };
    const first = renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
    first.unmount();
    profileQuery.v = { data: undefined, isLoading: false, isError: true };
    renderOverview();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
  });
});
