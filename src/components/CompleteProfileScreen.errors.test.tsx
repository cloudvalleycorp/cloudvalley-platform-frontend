import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { CompleteProfileScreen } from "@/components/CompleteProfileScreen";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user_id: "u1", email: "a@b.com", refreshSession: refresh }) }));
const redirect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/navigation", () => ({ redirectToLogin: redirect }));

const submit = async (response: Promise<Response>) => {
  vi.stubGlobal("fetch", vi.fn().mockReturnValue(response));
  render(<MemoryRouter><CompleteProfileScreen onSkip={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/Tu nombre completo/), { target: { value: "Ana Pérez" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar nombre" }));
};

describe("AUD-504: CompleteProfileScreen", () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.success).mockClear();
    refresh.mockReset();
    redirect.mockClear();
  });

  it.each([
    [403, /No tienes permiso/],
    [429, /muchos intentos/],
    [400, /Revisa tu nombre/],
    [500, /No pudimos guardar tu nombre/],
  ])("con %s muestra un mensaje propio y nunca el texto del servidor", async (status, re) => {
    await submit(Promise.resolve(new Response(JSON.stringify({ error: "TEXTO_CRUDO_DEL_SERVIDOR" }), { status })));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const text = String(vi.mocked(toast.error).mock.calls[0][0]);
    expect(text).toMatch(re);
    expect(text).not.toContain("TEXTO_CRUDO_DEL_SERVIDOR");
  });

  it("401 va a login", async () => {
    await submit(Promise.resolve(new Response("{}", { status: 401 })));
    await waitFor(() => expect(redirect).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("sin red avisa de la conexión", async () => {
    await submit(Promise.reject(new Error("red")));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No hay conexión. Revisa tu red y vuelve a intentar."));
  });

  it("si refreshSession devuelve false dice que el nombre se guardó y ofrece recargar", async () => {
    refresh.mockResolvedValue(false);
    await submit(Promise.resolve(new Response("{}", { status: 200 })));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe("Guardamos tu nombre. Recarga la página para continuar.");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("si refreshSession devuelve true no muestra aviso", async () => {
    refresh.mockResolvedValue(true);
    await submit(Promise.resolve(new Response("{}", { status: 200 })));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });
});
