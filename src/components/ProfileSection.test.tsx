import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ProfileSection } from "@/components/ProfileSection";

const auth = vi.hoisted(() => ({ role: "user" as string }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, email: "a@x.com", user_id: "u1", role: auth.role, full_name: "Ana", avatar_url: null, role_title: null, linkedin_url: null, refreshSession: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("ProfileSection: copy por perfil", () => {
  it("el inversor no lee 'lista de miembros de tu startup'", () => {
    auth.role = "investor";
    render(<ProfileSection />);
    expect(document.body.textContent).not.toMatch(/miembros de tu startup/);
    expect(document.body.textContent).toMatch(/miembros de tu fondo/);
  });
  it("el placeholder del Rol es propio de cada perfil (INV-52)", () => {
    auth.role = "investor";
    const { unmount } = render(<ProfileSection />);
    expect(screen.getByPlaceholderText("Ej: Partner, Analista")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Ej: CEO, CFO, Head of Growth")).toBeNull();
    unmount();
    auth.role = "user";
    const { unmount: unmount2 } = render(<ProfileSection />);
    expect(screen.getByPlaceholderText("Ej: CEO, CFO, Head of Growth")).toBeInTheDocument();
    unmount2();
    auth.role = "admin";
    render(<ProfileSection />);
    expect(screen.getByPlaceholderText("Ej: Operaciones")).toBeInTheDocument();
  });
  it("la startup sigue leyendo su propia lista", () => {
    auth.role = "user";
    render(<ProfileSection />);
    expect(document.body.textContent).toMatch(/miembros de tu startup/);
  });
});

describe("ProfileSection: accesibilidad y errores (AUD-535, AUD-536)", () => {
  it("AUD-536: nombre, rol y LinkedIn tienen nombre accesible", () => {
    auth.role = "user";
    render(<ProfileSection />);
    expect(screen.getByLabelText("Nombre completo")).toBeInTheDocument();
    expect(screen.getByLabelText("Rol")).toBeInTheDocument();
    expect(screen.getByLabelText("LinkedIn")).toBeInTheDocument();
  });

  const submitEmail = async (response: Promise<Response>) => {
    vi.stubGlobal("fetch", vi.fn(() => response));
    auth.role = "user";
    render(<ProfileSection />);
    fireEvent.click(screen.getByRole("button", { name: /Cambiar correo/ }));
    fireEvent.change(screen.getByLabelText("Nuevo correo"), { target: { value: "nuevo@x.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar enlace" }));
  };
  it("AUD-535: un 429 explica que hay que esperar", async () => {
    await submitEmail(Promise.resolve(new Response("{}", { status: 429 })));
    expect(await screen.findByText(/muchos intentos/)).toBeInTheDocument();
  });
  it("AUD-535: un 409 dice que el correo ya está en uso", async () => {
    await submitEmail(Promise.resolve(new Response("{}", { status: 409 })));
    expect(await screen.findByText(/ya está en uso/)).toBeInTheDocument();
  });
  it("AUD-535: con la red caída avisa en vez de quedarse en silencio", async () => {
    await submitEmail(Promise.reject(new Error("red")));
    expect(await screen.findByText(/No hay conexión/)).toBeInTheDocument();
  });
});
