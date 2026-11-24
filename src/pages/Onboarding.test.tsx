import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Onboarding from "@/pages/Onboarding";
import { INVITE_STORAGE_KEY } from "@/hooks/useInviteParams";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/components/onboarding/OwnerOnboarding", () => ({ OwnerOnboarding: () => <div>alta del dueño</div> }));
vi.mock("@/components/onboarding/FundOwnerOnboarding", () => ({ FundOwnerOnboarding: () => <div>alta del dueño del fondo</div> }));
vi.mock("@/contexts/AuthContext", () => ({ GET_SESSION_URL: "/get-session", useAuth: () => auth.v }));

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

const fetchMock = vi.fn();
beforeEach(() => {
  sessionStorage.clear();
  auth.v = {};
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Onboarding: enlaces retirados (?role= e ?invite=)", () => {
  it.each(["/onboarding?invite=tok-secreto", "/onboarding?role=user", "/onboarding?role=investor", "/onboarding?role=admin"])(
    "%s muestra el enlace no válido y no envía nada",
    async (url) => {
      renderAt(url);
      expect(screen.getByText(/no es válido o ya venció/)).toBeInTheDocument();
      expect(screen.getByText("Pídele a quien te invitó que te comparta uno nuevo.")).toBeInTheDocument();
      expect(screen.queryByText("alta del dueño")).toBeNull();
      expect(screen.queryByRole("button", { name: "Recibir enlace" })).toBeNull();
      expect(screen.queryByText(/Te unís como/)).toBeNull();
      await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/onboarding"));
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("el enlace no válido se mantiene al recargar sin parámetros en la URL", () => {
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ invite: "tok-secreto", savedAt: Date.now() }));
    renderAt("/onboarding");
    expect(screen.getByText(/no es válido o ya venció/)).toBeInTheDocument();
  });

  it("ofrece una salida: Ir al inicio", () => {
    renderAt("/onboarding?role=user");
    expect(screen.getByRole("button", { name: "Ir al inicio" })).toBeInTheDocument();
  });
});

describe("Onboarding: según el rol", () => {
  it("sin invitación, el dueño de startup ve su alta", () => {
    renderAt("/onboarding");
    expect(screen.getByText("alta del dueño")).toBeInTheDocument();
  });

  it("el dueño de un fondo ve el alta del fondo", () => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: true };
    renderAt("/onboarding");
    expect(screen.getByText("alta del dueño del fondo")).toBeInTheDocument();
  });

  it("un miembro del fondo no entra al alta del fondo", () => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: false };
    renderAt("/onboarding");
    expect(screen.queryByText("alta del dueño del fondo")).toBeNull();
  });
});

describe("Onboarding: unirse con código (?code=) se mantiene", () => {
  it("sin sesión pide el email y manda solo email y join_code (nunca role ni invite_token)", async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes("get-session") ? new Response("{}", { status: 401 }) : new Response("{}", { status: 200 })));
    renderAt("/onboarding?code=abc123");
    expect(await screen.findByText("Te estás uniendo a una organización existente")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Tu email"), { target: { value: "a@b.co" } });
    fireEvent.click(screen.getByRole("button", { name: "Recibir enlace" }));
    expect(await screen.findByText("Revisa tu correo")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => String(url).includes("accept-invite"));
    expect(JSON.parse(post![1].body)).toEqual({ email: "a@b.co", join_code: "ABC123" });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/onboarding"));
  });

  it("con sesión envía la solicitud de unión con el código", async () => {
    fetchMock.mockImplementation(async (url: string) => new Response("{}", { status: String(url).includes("request-membership") ? 201 : 200 }));
    renderAt("/onboarding?code=abc123");
    expect(await screen.findByText("Solicitud enviada")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => String(url).includes("request-membership"));
    expect(JSON.parse(post![1].body)).toEqual({ join_code: "abc123" });
  });

  it("un error temporal se explica en tú y deja reintentar", async () => {
    fetchMock.mockImplementation(async (url: string) => new Response("{}", { status: String(url).includes("request-membership") ? 500 : 200 }));
    renderAt("/onboarding?code=abc123");
    expect(await screen.findByText("No pudimos enviar tu solicitud")).toBeInTheDocument();
    expect(screen.getByText("Prueba de nuevo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
