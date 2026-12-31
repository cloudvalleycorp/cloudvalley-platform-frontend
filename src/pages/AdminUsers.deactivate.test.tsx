import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import AdminUsers from "@/pages/AdminUsers";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const member = { user_id: "u1", email: "ana@acme.test", full_name: "Ana", role: "user", company_id: "c1", company_name: "Acme", fund_id: null, fund_name: null, is_owner: true, is_active: true, created_at: null, last_login_at: null };
let patches: Record<string, unknown>[];
let users: unknown[];
let batchResponse: unknown;
let deleteMode: "ok" | "server-error" | "network";

beforeEach(() => {
  patches = [];
  deleteMode = "ok";
  users = [member];
  batchResponse = { message: "ok", results: [{ id: "u1", success: true }] };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      return json(batchResponse);
    }
    if (init?.method === "DELETE") {
      if (deleteMode === "network") throw new TypeError("network");
      if (deleteMode === "server-error") return json({ error: "boom" }, 503);
      return json({ message: "ok" });
    }
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AdminUsers /></MemoryRouter>
    </QueryClientProvider>,
  );

describe("AUD-059: desactivar un usuario pide confirmación con su consecuencia", () => {
  it("desde Editar: el primer clic abre la confirmación y no envía nada; Cancelar no desactiva", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("¿Desactivar a Ana?");
    expect(confirm).toHaveTextContent("Se cierra su sesión");
    expect(confirm).toHaveTextContent("No se elimina nada");
    // Ana es la única persona activa de Acme: solo aplica el caso "queda sin nadie".
    expect(confirm).toHaveTextContent("Acme queda sin ninguna persona activa. Nadie de su equipo podrá entrar.");
    expect(confirm).not.toHaveTextContent("pasa a ser dueño");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(0);
  });

  it("desde Editar: confirmar envía is_active false una sola vez", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ user_id: "u1", is_active: false }]));
  });

  it("en bloque: nombra a las personas, no envía hasta confirmar y Cancelar no desactiva", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    const bar = screen.getByRole("region", { name: "Acciones sobre la selección" });
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Ana");
    expect(confirm).toHaveTextContent("Se cierra su sesión");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(0);
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ user_ids: ["u1"], is_active: false }]));
  });
});

const other = (over: Record<string, unknown>) => ({ ...member, is_owner: false, ...over });

describe("Dueño que se desactiva: solo se muestra el caso que aplica", () => {
  const openDeactivate = async () => {
    renderPage();
    const edit = (await screen.findAllByRole("button", { name: /Editar/ }))[0];
    fireEvent.click(edit);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    return screen.findByRole("alertdialog");
  };

  it("con otro dueño activo no dice nada del rol de dueño", async () => {
    users = [member, other({ user_id: "u2", email: "bea@acme.test", full_name: "Bea", is_owner: true })];
    const confirm = await openDeactivate();
    expect(confirm).not.toHaveTextContent("pasa a ser dueño");
    expect(confirm).not.toHaveTextContent("queda sin ninguna persona activa");
  });

  it("con miembros activos nombra al sucesor (el más antiguo) y dice cómo recuperar el rol", async () => {
    users = [
      member,
      other({ user_id: "u2", email: "bea@acme.test", full_name: "Bea", created_at: "2026-03-01T00:00:00Z" }),
      other({ user_id: "u3", email: "cris@acme.test", full_name: "Cris", created_at: "2026-01-01T00:00:00Z" }),
      other({ user_id: "u4", email: "dani@acme.test", full_name: "Dani", is_active: false, created_at: "2025-01-01T00:00:00Z" }),
    ];
    const confirm = await openDeactivate();
    expect(confirm).toHaveTextContent("Cris pasa a ser dueño de Acme, por ser el miembro activo más antiguo.");
    expect(confirm).toHaveTextContent("Si reactivas a Ana, vuelve como miembro: tendrás que devolverle el rol desde Editar.");
  });
});

describe("Desactivar en bloque: los que fallan quedan seleccionados y se dice por qué", () => {
  it("avisa con el nombre y el motivo del servidor y conserva solo la fila fallida", async () => {
    users = [
      other({ user_id: "u1", email: "ana@acme.test", full_name: "Ana" }),
      other({ user_id: "u2", email: "bea@acme.test", full_name: "Bea" }),
    ];
    batchResponse = { results: [{ id: "u1", success: true }, { id: "u2", success: false, error: "No puedes desactivar a la única persona dueña." }] };
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    const bar = screen.getByRole("region", { name: "Acciones sobre la selección" });
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Se cierra su sesión");
    fireEvent.click(within(confirm).getByRole("button", { name: "Desactivar" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No pudimos desactivar a Bea: No puedes desactivar a la única persona dueña.", { duration: 12000 }),
    );
    await waitFor(() => expect(screen.getByRole("region", { name: "Acciones sobre la selección" })).toHaveTextContent("1 usuario seleccionado"));
  });

  it("con un dueño en la selección la frase condicional suma que al reactivar vuelve como miembro", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    const bar = screen.getByRole("region", { name: "Acciones sobre la selección" });
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("el rol de dueño pasa al miembro activo más antiguo");
    expect(confirm).toHaveTextContent("Al reactivarla, vuelve como miembro.");
  });
});

describe("Eliminar un usuario: el fallo queda visible dentro del formulario (B3)", () => {
  const openRemove = async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("button", { name: /Eliminar/ }));
    return { form, confirm: await screen.findByRole("alertdialog") };
  };

  it("un fallo de red deja un error visible y no declara éxito", async () => {
    deleteMode = "network";
    const { form, confirm } = await openRemove();
    fireEvent.click(within(confirm).getByRole("button", { name: /Eliminar/ }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("No se pudo eliminar al usuario porque no hubo conexión con el servidor");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un 503 deja el error visible con el texto de siempre para esta acción", async () => {
    deleteMode = "server-error";
    const { form, confirm } = await openRemove();
    fireEvent.click(within(confirm).getByRole("button", { name: /Eliminar/ }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("No se pudo eliminar al usuario porque el servidor falló (error 503)");
    expect(toast.success).not.toHaveBeenCalled();
  });
});
