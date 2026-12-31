import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProfileSection } from "@/components/ProfileSection";
import { toast } from "sonner";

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

  it("AUD-066: un 403 con recent_login_required pide ingresar de nuevo, no dice que falta permiso", async () => {
    await submitEmail(Promise.resolve(new Response(JSON.stringify({ code: "recent_login_required", error: "TEXTO_CRUDO" }), { status: 403 })));
    expect(await screen.findByText(/vuelve a ingresar con el enlace de tu correo/)).toBeInTheDocument();
    expect(screen.queryByText(/TEXTO_CRUDO/)).not.toBeInTheDocument();
  });
  it("AUD-066: un 403 sin código sigue diciendo que falta permiso", async () => {
    await submitEmail(Promise.resolve(new Response("{}", { status: 403 })));
    expect(await screen.findByText(/No tienes permiso para cambiar el correo/)).toBeInTheDocument();
  });
  it("AUD-066: un 500 no muestra texto del servidor", async () => {
    await submitEmail(Promise.resolve(new Response(JSON.stringify({ error: "TEXTO_CRUDO" }), { status: 500 })));
    expect(await screen.findByText(/No pudimos enviar el enlace/)).toBeInTheDocument();
    expect(screen.queryByText(/TEXTO_CRUDO/)).not.toBeInTheDocument();
  });
  it.each([
    [429, /muchos intentos/],
    [403, /No tienes permiso para editar/],
    [400, /Revisa los datos del perfil/],
    [500, /No pudimos actualizar el perfil/],
  ])("AUD-066: guardar el perfil con %s da un mensaje propio", async (status, re) => {
    vi.mocked(toast.error).mockClear();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "TEXTO_CRUDO" }), { status })));
    render(<ProfileSection />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const text = String(vi.mocked(toast.error).mock.calls[0][0]);
    expect(text).toMatch(re);
    expect(text).not.toContain("TEXTO_CRUDO");
  });
});

describe("ProfileSection: alto de los campos", () => {
  it("los campos usan control-h (44 en táctil) sin un alto fijo que lo pise", () => {
    auth.role = "user";
    render(<ProfileSection />);
    for (const label of ["Nombre completo", "Rol", "LinkedIn"]) {
      const cls = screen.getByLabelText(label).className;
      expect(cls, label).toContain("control-h");
      expect(cls, label).not.toContain("h-btn-md");
    }
  });
});
