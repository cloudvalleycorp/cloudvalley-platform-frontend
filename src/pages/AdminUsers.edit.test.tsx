import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const user = { user_id: "u1", email: "ana@acme.com", full_name: "Ana", role: "user", company_id: "c1", company_name: "Acme", fund_id: null, fund_name: null, is_owner: false, is_active: true, created_at: null, last_login_at: null };
const ownerFounder = { ...user, user_id: "u2", email: "dueno@acme.com", full_name: "Dueña", is_owner: true };
const ownerFund = { ...user, user_id: "u3", email: "dueno@fondo.com", full_name: "Fondista", role: "investor", company_id: null, company_name: null, fund_id: "f1", fund_name: "Fondo X", is_owner: true };
let users: unknown[] = [user];
let patchResponse: () => Promise<Response>;

beforeEach(() => {
  vi.clearAllMocks();
  users = [user];
  patchResponse = async () => json({ error: "boom" }, 500);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "PATCH") return patchResponse();
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users });
  });
});
afterEach(() => vi.restoreAllMocks());

const openEdit = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AdminUsers /></MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
  await screen.findByRole("dialog");
};

describe("AdminUsers: Editar usuario", () => {
  it("un error del servidor se muestra al pie del diálogo (role=alert), no como toast 'Error 500'", async () => {
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/No se pudo guardar los cambios del usuario/);
    expect(alert).toHaveTextContent(/reintenta/i);
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("un error de red también se explica en el diálogo", async () => {
    patchResponse = async () => { throw new TypeError("fail"); };
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no hubo conexión/);
  });

  it("con el pedido en curso Cancelar queda deshabilitado, la X se oculta y Escape no cierra", async () => {
    let release!: (r: Response) => void;
    patchResponse = () => new Promise<Response>((r) => { release = r; });
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled());
    expect(screen.queryByRole("button", { name: "Cerrar" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    release(json({}));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("ADM-10: abre sin el correo enfocado, con el correo de solo lectura hasta pedir cambiarlo", async () => {
    await openEdit();
    const email = screen.getByLabelText("Correo") as HTMLInputElement;
    expect(document.activeElement).not.toBe(email);
    expect(email.readOnly).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cambiar correo" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Correo"));
    expect((screen.getByLabelText("Correo") as HTMLInputElement).readOnly).toBe(false);
  });

  it("ADM-10: Desactivar y Eliminar viven en la zona de peligro, no junto a Cancelar y Guardar", async () => {
    await openEdit();
    const zone = screen.getByRole("heading", { name: "Zona de peligro" }).closest("section")!;
    expect(zone).toHaveTextContent("Desactivar");
    expect(zone).toHaveTextContent("Eliminar");
    expect(screen.getByRole("button", { name: "Guardar" }).closest("section")).toBeNull();
  });

  it("ADM-14: la lista nombra Founder (no Usuario) y marca al dueño", async () => {
    users = [ownerFounder, ownerFund, user];
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminUsers /></MemoryRouter>
      </QueryClientProvider>,
    );
    const rowOf = async (email: string) => (await screen.findByText(email)).closest("tr")!;
    expect(await rowOf("dueno@acme.com")).toHaveTextContent("Founder, dueño");
    expect(await rowOf("dueno@fondo.com")).toHaveTextContent("Fondo, dueño");
    const member = await rowOf("ana@acme.com");
    expect(member).toHaveTextContent("Founder");
    expect(member).not.toHaveTextContent("dueño");
    expect(screen.queryByText("Usuario")).toBeNull();
  });
});

describe("AUD-057: editarse a uno mismo", () => {
  const selfAdmin = { ...user, user_id: "a", email: "admin@cv.com", full_name: "Admin", role: "admin", company_id: null, company_name: null };
  const otherAdmin = { ...selfAdmin, user_id: "a2", email: "otra@cv.com", full_name: "Otra" };

  it("con la cuenta propia el rol queda deshabilitado, no hay zona de peligro y la nota va enlazada al selector", async () => {
    users = [selfAdmin, otherAdmin];
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminUsers /></MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click((await screen.findAllByRole("button", { name: /Editar/ }))[0]);
    await screen.findByRole("dialog");
    const role = screen.getByRole("combobox", { name: "Rol" });
    expect(role).toBeDisabled();
    expect(role).toHaveAttribute("aria-describedby", "edit-user-self-note");
    expect(screen.getByRole("dialog")).toHaveTextContent("Tu propio rol y tu cuenta solo los puede cambiar otra persona admin.");
    expect(screen.queryByRole("heading", { name: "Zona de peligro" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Desactivar" })).toBeNull();
  });

  it("si es el único admin activo, la nota dice qué hacer", async () => {
    users = [selfAdmin];
    await openEdit();
    expect(screen.getByRole("dialog")).toHaveTextContent("Eres el único admin: para cambiar tu rol, primero da de alta a otra persona admin.");
  });

  it("el correo se compara sin mayúsculas ni espacios", async () => {
    users = [{ ...selfAdmin, email: " Admin@CV.com " }];
    await openEdit();
    expect(screen.getByRole("combobox", { name: "Rol" })).toBeDisabled();
    expect(screen.queryByRole("heading", { name: "Zona de peligro" })).toBeNull();
  });

  it("con otra cuenta siguen habilitados", async () => {
    await openEdit();
    expect(screen.getByRole("combobox", { name: "Rol" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Desactivar" })).toBeEnabled();
    expect(screen.getByRole("dialog")).not.toHaveTextContent("Tu propio rol");
  });
});
