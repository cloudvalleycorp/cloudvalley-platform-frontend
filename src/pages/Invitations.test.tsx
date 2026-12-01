import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Invitations from "@/pages/Invitations";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ refreshSession: vi.fn() }) }));

const info = (target_type: string) => ({
  invitation_id: "i1", target_type, target_name: "Acme", invited_by_name: "Ana", status: "pending", expires_at: "2026-12-01",
});
const mockInfo = (target_type: string) =>
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => info(target_type) })));
const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/invitations?invitation_id=i1"]}>
      <Invitations />
    </MemoryRouter>
  );

beforeEach(() => vi.unstubAllGlobals());

describe("Invitations: aviso al invitado (D73)", () => {
  it("a una startup muestra qué podrá hacer un miembro", async () => {
    mockInfo("company");
    renderPage();
    expect(await screen.findByTestId("member-notice")).toHaveTextContent("Como miembro vas a poder cargar valores y armar borradores de reportes.");
  });
  it("a un fondo no muestra el aviso de la startup", async () => {
    mockInfo("fund");
    renderPage();
    await screen.findByRole("button", { name: "Aceptar invitación" });
    expect(screen.queryByTestId("member-notice")).not.toBeInTheDocument();
  });
  it("una invitación vencida lo dice y no ofrece aceptar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...info("company"), status: "expired" }) })));
    renderPage();
    expect(await screen.findByRole("heading", { name: "Esta invitación venció" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
  });
});
