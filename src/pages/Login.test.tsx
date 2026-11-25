import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "@/pages/Login";

vi.mock("@/contexts/AuthContext", () => ({
  REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link",
  useAuth: () => ({ user: null, loading: false }),
}));

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
});
afterEach(() => vi.restoreAllMocks());

const type = (v: string) => fireEvent.change(screen.getByLabelText("Email"), { target: { value: v } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Enviar enlace de acceso" }));

describe("Login: formato de email (A-12)", () => {
  it.each(["hola", "hola@", "hola@dominio", "a b@c.com"])("%j: avisa el formato y no envía nada", (v) => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type(v);
    submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Revisa el email: tiene que ser algo como nombre@empresa.com.");
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("un email válido se envía sin espacios y pasa al aviso de enlace", async () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("  ana@empresa.com ");
    submit();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body))).toEqual({ email: "ana@empresa.com" });
    expect(await screen.findByText(/Si tu email está habilitado/)).toBeInTheDocument();
  });

  it("al corregir el valor desaparece el aviso", () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("hola");
    submit();
    type("hola@x.com");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ofrece hablar con el equipo y explica un código de invitación inválido sin revelar cuentas", () => {
    render(<MemoryRouter initialEntries={["/login?error=invite_code_invalid"]}><Login /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Hablar con el equipo" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
    expect(screen.getByText(/El código de invitación no es válido/)).toBeInTheDocument();
  });

  it("tras enviar, ofrece escribir a team@cloudvalley.vc si no llega nada", async () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    expect(await screen.findByText(/Si aún no tienes cuenta o no recibes el enlace, escríbenos a/)).toBeInTheDocument();
  });
});

describe("Login: errores de los enlaces de registro", () => {
  it.each([
    ["signup_full", "Hoy se alcanzó el máximo de registros. Vuelve a intentarlo mañana."],
    ["link_unavailable", "Este enlace no está disponible."],
    ["startup_name_taken", "Ya existe una startup con ese nombre."],
  ])("?error=%s muestra un aviso uniforme", (code, text) => {
    render(<MemoryRouter initialEntries={[`/login?error=${code}`]}><Login /></MemoryRouter>);
    expect(screen.getByRole("alert")).toHaveTextContent(text);
  });
});
