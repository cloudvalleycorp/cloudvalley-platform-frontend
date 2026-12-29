import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ReauthPanel } from "./ReauthPanel";

const h = vi.hoisted(() => ({ auth: { email: "ana@example.com", signOut: vi.fn() } as { email: string | null; signOut: () => void } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth, REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link" }));

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
const view = (panel: JSX.Element) =>
  render(
    <MemoryRouter initialEntries={["/settings/memoria"]}>
      <Routes>
        <Route path="*" element={<><Where />{panel}</>} />
      </Routes>
    </MemoryRouter>,
  );

let magicLink: (init: RequestInit) => { status?: number; body?: unknown };
const requests: { url: string; body: Record<string, unknown> | null }[] = [];

beforeEach(() => {
  h.auth = { email: "ana@example.com", signOut: vi.fn() };
  requests.length = 0;
  magicLink = () => ({ body: {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      // La consulta del desafío es un GET a la misma ruta: sin Turnstile (404).
      if (!String(url).endsWith("/request-magic-link") || init?.method !== "POST") return new Response("{}", { status: 404 });
      requests.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
      const r = magicLink(init as RequestInit);
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const click = async (el: Element) => void (await act(async () => void fireEvent.click(el)));

describe("ReauthPanel", () => {
  it("P-01: al aparecer se desplaza a la vista y lleva el foco a su acción principal", () => {
    const scroll = vi.fn();
    const proto = window.HTMLElement.prototype as unknown as { scrollIntoView?: unknown };
    const prev = proto.scrollIntoView;
    proto.scrollIntoView = scroll;
    try {
      view(<ReauthPanel />);
      expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "nearest" }));
      expect(screen.getByRole("button", { name: "Confirmar que soy yo" })).toHaveFocus();
    } finally {
      proto.scrollIntoView = prev;
    }
  });

  it("envía el enlace con el correo de la sesión y un next sin consulta, sin navegar a Login ni abrir ventanas", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const onSent = vi.fn();
    view(<ReauthPanel next="/conectar-ia/abc?x=1#y" onSent={onSent} />);
    await click(screen.getByRole("button", { name: "Confirmar que soy yo" }));
    expect(requests).toHaveLength(1);
    expect(requests[0].body).toEqual({ email: "ana@example.com", next: "/conectar-ia/abc" });
    expect(await screen.findByText(/Te enviamos un enlace a ana@example\.com/)).toBeInTheDocument();
    expect(onSent).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("where").textContent).toBe("/settings/memoria");
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("un doble clic envía una sola vez y no muestra el aviso de envío antes de la respuesta", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).endsWith("/request-magic-link") || init?.method !== "POST") return new Response("{}", { status: 404 });
        requests.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        await gate;
        return new Response("{}", { status: 200 });
      }),
    );
    view(<ReauthPanel />);
    const button = screen.getByRole("button", { name: "Confirmar que soy yo" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.queryByText(/Te enviamos un enlace/)).toBeNull();
    await act(async () => release());
    await screen.findByText(/Te enviamos un enlace/);
    expect(requests).toHaveLength(1);
  });

  it("429: avisa del límite y no dice que envió nada", async () => {
    magicLink = () => ({ status: 429, body: { code: "rate_limited" } });
    view(<ReauthPanel />);
    await click(screen.getByRole("button", { name: "Confirmar que soy yo" }));
    expect(await screen.findByText(/Recibimos muchas solicitudes de acceso/)).toBeInTheDocument();
    expect(screen.queryByText(/Te enviamos un enlace/)).toBeNull();
  });

  it("503 o red caída: error genérico y sin aviso de envío", async () => {
    magicLink = () => ({ status: 503, body: {} });
    view(<ReauthPanel />);
    await click(screen.getByRole("button", { name: "Confirmar que soy yo" }));
    expect(await screen.findByText("No pudimos enviar el enlace. Prueba de nuevo en un momento.")).toBeInTheDocument();
    expect(screen.queryByText(/Te enviamos un enlace/)).toBeNull();
  });

  it("sin correo en la sesión: no envía, muestra su texto y ofrece Entrar de nuevo, que cierra la sesión", async () => {
    h.auth = { email: null, signOut: vi.fn() };
    view(<ReauthPanel />);
    expect(screen.queryByRole("button", { name: "Confirmar que soy yo" })).toBeNull();
    expect(screen.getByText(/tu sesión no trae un correo/)).toBeInTheDocument();
    await click(screen.getByRole("button", { name: "Entrar de nuevo" }));
    expect(h.auth.signOut).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(0);
  });

  it("sin correo y con acción secundaria propia: solo esa acción, sin Entrar de nuevo", () => {
    h.auth = { email: "  ", signOut: vi.fn() };
    view(<ReauthPanel noEmailText="Sin correo." secondary={<button type="button">Volver a Claude</button>} />);
    expect(screen.getByText("Sin correo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a Claude" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrar de nuevo" })).toBeNull();
  });

  it("con newTabHint muestra el aviso y no ofrece ningún enlace a Login", () => {
    view(<ReauthPanel newTabHint="Se abrirá en otra pestaña." />);
    expect(screen.getByText("Se abrirá en otra pestaña.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("el cuerpo puede ser una función del correo", () => {
    view(<ReauthPanel body={(email) => `Enviaremos a ${email}.`} />);
    expect(screen.getByText("Enviaremos a ana@example.com.")).toBeInTheDocument();
  });
});

describe("ReauthPanel: reenvío", () => {
  it("tras enviar queda bloqueado un tiempo y luego permite reenviar", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      view(<ReauthPanel />);
      await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Confirmar que soy yo" })));
      const button = screen.getByRole("button", { name: "Confirmar que soy yo" });
      expect(button).toBeDisabled();
      await act(async () => void vi.advanceTimersByTime(65_000));
      expect(screen.getByRole("button", { name: "Confirmar que soy yo" })).not.toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });
});
