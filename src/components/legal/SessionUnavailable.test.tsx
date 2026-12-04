import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/contexts/AuthContext";
import { LegalGate } from "@/components/legal/LegalGate";
import { SESSION_RETRY } from "@/lib/sessionFetch";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
let reply: () => Response;

beforeEach(() => {
  SESSION_RETRY.delaysMs = [0, 0]; // los reintentos se prueban en sessionFetch.test.ts; aquí solo importa la pantalla final
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply());
});

const renderApp = () =>
  render(
    <MemoryRouter>
      <AuthProvider>
        <LegalGate>
          <p>rutas de la app</p>
        </LegalGate>
      </AuthProvider>
    </MemoryRouter>,
  );

describe("no poder comprobar la sesión no es no tenerla (sin bucle de ingreso)", () => {
  it.each([
    ["503", () => json({ code: "temporarily_unavailable" }, 503)],
    ["403 de aceptación legal", () => json({ code: "terms_acceptance_required" }, 403)],
  ])("con %s ofrece reintentar y no monta las rutas", async (_name, response) => {
    reply = response;
    renderApp();
    expect(await screen.findByRole("heading", { name: "No pudimos comprobar tu sesión" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByText("rutas de la app")).toBeNull();
  });

  it("un 503 pasajero se recupera solo: no aparece el aviso", async () => {
    let calls = 0;
    reply = () => (++calls === 1 ? json({}, 503) : json({ error: "No autenticado" }, 401));
    renderApp();
    expect(await screen.findByText("rutas de la app")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "No pudimos comprobar tu sesión" })).toBeNull();
  });

  it("con 401 es sin sesión: se montan las rutas, que llevan a ingresar", async () => {
    reply = () => json({ error: "No autenticado" }, 401);
    renderApp();
    expect(await screen.findByText("rutas de la app")).toBeInTheDocument();
  });
});
