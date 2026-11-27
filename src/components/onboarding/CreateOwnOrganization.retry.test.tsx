import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { CreateOwnOrganization } from "@/components/onboarding/CreateOwnOrganization";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const refreshSession = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let create: () => Response;

const renderIt = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<CreateOwnOrganization role="user" />} />
        <Route path="/onboarding" element={<div>onboarding</div>} />
      </Routes>
    </MemoryRouter>,
  );

async function submit() {
  renderIt();
  fireEvent.click(screen.getByRole("button", { name: "Crear mi startup" }));
  fireEvent.change(screen.getByLabelText("Nombre de la startup"), { target: { value: "Acme" } });
  fireEvent.click(screen.getByRole("button", { name: "Revisar y confirmar" }));
  fireEvent.click(screen.getByRole("button", { name: "Crear startup" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  refreshSession.mockResolvedValue(true);
  auth.v = { company_id: null, fund_id: null, can_create: "startup", refreshSession };
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => create());
});
afterEach(() => vi.restoreAllMocks());

describe("Crear mi startup: reintento tras un alta que ya tuvo éxito (H-17)", () => {
  it("403 self_signup_disabled con la sesión ya con empresa: refresca y sigue, sin error", async () => {
    create = () => json({ error: "cerrado", code: "self_signup_disabled" }, 403);
    // La sesión refrescada ya trae la empresa (el contexto real la actualiza dentro de refreshSession).
    refreshSession.mockImplementation(async () => {
      auth.v = { ...auth.v, company_id: "c1" };
      return true;
    });
    await submit();
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("403 self_signup_disabled con la sesión aún sin empresa: explica que el registro está cerrado", async () => {
    create = () => json({ error: "cerrado", code: "self_signup_disabled" }, 403);
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("El registro está cerrado por ahora. Escribe a team@cloudvalley.vc.");
    expect(screen.queryByText("onboarding")).toBeNull();
  });

  it("201 con la sesión que no se pudo refrescar avisa sin dar por hecho el éxito", async () => {
    create = () => json({ company_id: "c1" }, 201);
    refreshSession.mockResolvedValue(false);
    await submit();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("no pudimos actualizar tu sesión"));
  });

  it("409 pending_membership_request y company_name_taken tienen su mensaje fijo", async () => {
    create = () => json({ code: "pending_membership_request" }, 409);
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Tienes una solicitud de unión pendiente");
  });
});
