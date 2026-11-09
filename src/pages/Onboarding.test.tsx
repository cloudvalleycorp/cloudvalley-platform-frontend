import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Onboarding from "@/pages/Onboarding";
import { INVITE_STORAGE_KEY } from "@/hooks/useInviteParams";

vi.mock("@/components/onboarding/OwnerOnboarding", () => ({ OwnerOnboarding: () => <div>alta del dueño</div> }));
vi.mock("@/contexts/AuthContext", () => ({ GET_SESSION_URL: "/get-session", useAuth: () => ({}) }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <Onboarding />
    </MemoryRouter>
  );

beforeEach(() => sessionStorage.clear());

describe("Onboarding: tokens de invitación", () => {
  it("el token sale de la URL y el flujo de invitación sigue", async () => {
    renderAt("/onboarding?invite=tok-secreto");
    expect(screen.getByText("Bienvenido a CloudValley")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/onboarding"));
    expect(sessionStorage.getItem(INVITE_STORAGE_KEY)).toContain("tok-secreto");
  });

  it("al recargar sin token en la URL el flujo de invitación se mantiene", () => {
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ invite: "tok-secreto", savedAt: Date.now() }));
    renderAt("/onboarding");
    expect(screen.getByText("Bienvenido a CloudValley")).toBeInTheDocument();
    expect(screen.queryByText("alta del dueño")).not.toBeInTheDocument();
  });

  it("sin invitación es el alta del dueño", () => {
    renderAt("/onboarding");
    expect(screen.getByText("alta del dueño")).toBeInTheDocument();
  });

  it("un rol desconocido muestra el link inválido", () => {
    renderAt("/onboarding?role=admin");
    expect(screen.getByText(/no es válido o ya venció/)).toBeInTheDocument();
  });
});
