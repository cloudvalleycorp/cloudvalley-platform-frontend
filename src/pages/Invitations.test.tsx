import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

describe("Invitations: error al decidir (AUD-297)", () => {
  const decideWith = async (res: unknown) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "POST" ? (res instanceof Error ? Promise.reject(res) : res) : { ok: true, status: 200, json: async () => info("company") })),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Aceptar invitación" }));
  };
  it("con la red caída o un 5xx no manda a Configuración: los mismos botones reintentan", async () => {
    await decideWith(new Error("red"));
    expect(await screen.findByText(/Revisa tu conexión/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ir a Configuración" })).toBeNull();
  });
  it("si ya perteneces a otra organización ofrece ir a Configuración, con texto propio", async () => {
    await decideWith({ ok: false, status: 400, json: async () => ({ error: "Ya perteneces a una startup/fondo. Sal de la actual" }) });
    expect(await screen.findByRole("link", { name: "Ir a Configuración" })).toBeInTheDocument();
    expect(screen.queryByText(/startup\/fondo/)).toBeNull();
    expect(screen.getByText("Tu cuenta ya pertenece a otra startup. Para aceptar esta invitación, primero deja tu startup actual desde Configuración.")).toBeInTheDocument();
  });
  it.each([
    [404, { error: "Invitación no encontrada" }, /ya no está disponible/],
    [409, { error: "invitation_unavailable raw", code: "invitation_unavailable" }, /No pudimos procesar tu decisión/],
    [500, { error: "Internal Server Error: Traceback" }, /problema temporal/],
  ])("AUD-026: con %i no se muestra el error crudo del servidor", async (status, body, expected) => {
    await decideWith({ ok: false, status, json: async () => body });
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.queryByText(/Traceback|invitation_unavailable|no encontrada/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Ir a Configuración" })).toBeNull();
  });
  it.each([
    [404, { error: "Invitación no encontrada" }],
    [409, { error: "invitation_unavailable raw", code: "invitation_unavailable" }],
    [400, { error: "La invitación venció" }],
    [400, { error: "La invitación ya fue resuelta" }],
    [400, { error: "Ya perteneces a una startup/fondo" }],
  ])("con %i terminal los botones siguen visibles, con texto propio y enlace de salida", async (status, body) => {
    await decideWith({ ok: false, status, json: async () => body });
    expect(await screen.findByRole("link", { name: /Volver al inicio|Ir a Configuración/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aceptar invitación" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rechazar invitación" })).toBeInTheDocument();
    expect(screen.queryByText(/startup\/fondo|invitation_unavailable|no encontrada/)).toBeNull();
  });
  it("P2-4: un 5xx temporal conserva los botones para reintentar", async () => {
    await decideWith({ ok: false, status: 500, json: async () => ({}) });
    expect(await screen.findByText(/problema temporal/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aceptar invitación" })).toBeEnabled();
  });
});

describe("Invitations: foco y área táctil (AUD-587, AUD-589)", () => {
  it("AUD-589: tras un error al decidir el foco va al mensaje, no a body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "POST" ? { ok: false, status: 404, json: async () => ({}) } : { ok: true, status: 200, json: async () => info("company") },
      ),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Aceptar invitación" }));
    const link = await screen.findByRole("link", { name: "Volver al inicio" });
    const message = link.closest("section") as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(message));
    expect(document.activeElement).not.toBe(document.body);
  });
  it("AUD-587: botones y enlaces de salida llevan el área táctil de 44 px (hit-target)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "POST" ? { ok: false, status: 404, json: async () => ({}) } : { ok: true, status: 200, json: async () => info("company") },
      ),
    );
    renderPage();
    const accept = await screen.findByRole("button", { name: "Aceptar invitación" });
    expect(screen.getByRole("button", { name: "Rechazar invitación" }).className).toContain("hit-target");
    expect(accept.className).toContain("hit-target");
    fireEvent.click(accept);
    expect((await screen.findByRole("link", { name: "Volver al inicio" })).className).toContain("hit-target");
  });
});
