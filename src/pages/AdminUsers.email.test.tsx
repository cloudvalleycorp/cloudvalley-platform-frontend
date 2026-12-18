import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let posts: Record<string, unknown>[];
let resends: Record<string, unknown>[];
let resendOk = true;

beforeEach(() => {
  vi.clearAllMocks();
  posts = [];
  resends = [];
  resendOk = true;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "POST" && url.includes("resend-user-access")) {
      resends.push(JSON.parse(String(init.body)));
      return resendOk ? json({ sent: ["u9"], failed: [] }) : json({ error: "x" }, 500);
    }
    if (init?.method === "POST" && url.includes("manage-users")) {
      posts.push(JSON.parse(String(init.body)));
      return json({ user_id: "u9" }, 201);
    }
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

const open = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click((await screen.findAllByRole("button", { name: /Nuevo usuario/ }))[0]);
  await screen.findByRole("dialog");
};
const dialogInputs = () => ({ email: screen.getByLabelText("Correo"), name: screen.getByLabelText("Nombre completo") });

describe("AdminUsers: formato de email al crear (A-02)", () => {
  it("un email sin formato no se envía y el campo explica el error", async () => {
    await open();
    const { email, name } = dialogInputs();
    fireEvent.change(email, { target: { value: "no-es-un-email" } });
    fireEvent.change(name, { target: { value: "Ana Gómez" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Revisa el correo: tiene que ser algo como nombre@empresa.com.");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(posts).toHaveLength(0);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("el alta del admin envía is_owner cuando se marca 'Dueño de la startup'", async () => {
    await open();
    const { email, name } = dialogInputs();
    fireEvent.change(email, { target: { value: "ana@acme.com" } });
    fireEvent.change(name, { target: { value: "Ana Gómez" } });
    const dialog = screen.getByRole("dialog");
    const startupSelect = within(dialog).getAllByRole("combobox").find((c) => /Seleccionar startup/.test(c.textContent ?? ""))!;
    startupSelect.focus();
    fireEvent.keyDown(startupSelect, { key: "ArrowDown" });
    fireEvent.click(await screen.findByText("Acme"));
    expect(screen.getByText("Puede completar el perfil, invitar a su equipo y compartir con fondos.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Dueño de la startup" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ role: "user", company_id: "c1", is_owner: true });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Usuario creado. Enviamos el acceso a ana@acme.com. El enlace es de un solo uso y vence en 7 días."));
    expect(resends).toEqual([{ user_id: "u9" }]);
    expect(screen.queryByText(/Generar link de invitación/)).toBeNull();
  });

  it("Reenviar acceso: confirma con el correo y, si falla, avisa y deja reintentar", async () => {
    const users = [
      { user_id: "o1", email: "dueno@acme.com", full_name: "Dueña", role: "user", company_id: "c1", company_name: "Acme", fund_id: null, fund_name: null, is_owner: true, is_active: true, created_at: null, last_login_at: null },
      { user_id: "o2", email: "dueno@fondo.com", full_name: "Dueño F", role: "investor", company_id: null, company_name: null, fund_id: "f1", fund_name: "Fondo", is_owner: true, is_active: true, created_at: null, last_login_at: null },
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
      const url = String(u);
      if (url.includes("resend-user-access")) {
        resends.push(JSON.parse(String(init?.body)));
        return resendOk ? json({ sent: ["o1"], failed: [] }) : json({ error: "x" }, 500);
      }
      if (url.includes("list-companies")) return json({ companies: [] });
      if (url.includes("list-funds")) return json({ funds: [] });
      return json({ users });
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminUsers /></MemoryRouter>
      </QueryClientProvider>,
    );
    expect((await screen.findAllByText("Aún no ingresó")).length).toBe(2);
    expect(screen.getByRole("button", { name: "Reenviar acceso a Dueño F" })).toBeInTheDocument();
    resendOk = false;
    fireEvent.click(screen.getByRole("button", { name: "Reenviar acceso a Dueña" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar" }));
    expect(screen.getByText("Enviaremos un nuevo acceso a dueno@acme.com. El anterior dejará de servir. El nuevo es de un solo uso y vence en 7 días.")).toBeInTheDocument();
    expect(screen.queryByText(/magic link/i)).not.toBeInTheDocument();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No pudimos reenviar el acceso a dueno@acme.com. Puedes reintentarlo."));
    resendOk = true;
    fireEvent.click(screen.getByRole("button", { name: "Reenviar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Enviamos un nuevo acceso a dueno@acme.com. El anterior ya no sirve. El nuevo es de un solo uso y vence en 7 días."));
    expect(resends).toEqual([{ user_id: "o1" }, { user_id: "o1" }]);
  });

  it("el botón Reenviar acceso lleva un ícono de sobre y no de cadena, porque envía un correo y no copia un link (ADM-27)", async () => {
    const users = [
      { user_id: "o1", email: "dueno@acme.com", full_name: "Dueña", role: "user", company_id: "c1", company_name: "Acme", fund_id: null, fund_name: null, is_owner: true, is_active: true, created_at: null, last_login_at: null },
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      const url = String(u);
      if (url.includes("list-companies")) return json({ companies: [] });
      if (url.includes("list-funds")) return json({ funds: [] });
      return json({ users });
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminUsers /></MemoryRouter>
      </QueryClientProvider>,
    );
    const boton = await screen.findByRole("button", { name: "Reenviar acceso a Dueña" });
    expect(boton.querySelector("svg.lucide-mail")).not.toBeNull();
    expect(boton.querySelector('svg[class*="lucide-link"]')).toBeNull();
  });

  it("si el envío del acceso falla, avisa y no duplica el usuario", async () => {
    resendOk = false;
    await open();
    const { email, name } = dialogInputs();
    fireEvent.change(email, { target: { value: "ana@acme.com" } });
    fireEvent.change(name, { target: { value: "Ana Gómez" } });
    const dialog = screen.getByRole("dialog");
    const startupSelect = within(dialog).getAllByRole("combobox").find((c) => /Seleccionar startup/.test(c.textContent ?? ""))!;
    startupSelect.focus();
    fireEvent.keyDown(startupSelect, { key: "ArrowDown" });
    fireEvent.click(await screen.findByText("Acme"));
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Usuario creado, el acceso no se envió. Reenvíalo desde la lista."));
    expect(posts).toHaveLength(1);
  });
});
