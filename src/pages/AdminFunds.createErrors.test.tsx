import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFunds from "@/pages/AdminFunds";
import { UNCONFIRMED_CHANGE_MESSAGE } from "@/lib/adminGateway";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "a" }, loading: false, isAdmin: true, role: "admin" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let postBehavior: () => Response;
let listCalls = 0;

beforeEach(() => {
  vi.clearAllMocks();
  listCalls = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    if (init?.method === "POST") return postBehavior();
    if (String(u).includes("list-funds")) {
      listCalls += 1;
      return json({ funds: [{ fund_id: "f1", name: "Fondo Norte", is_active: true, portfolio: [], created_at: null, is_demo: false }] });
    }
    return json({ companies: [], users: [], funds: [], next_cursor: null });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/funds"]}>
        <AdminFunds />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const createFund = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Nuevo fondo" }));
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Fondo Sur" } });
  fireEvent.click(screen.getByRole("button", { name: "Crear" }));
};

// El error debe vivir en el pie del diálogo (FormDialog), con ícono, y ser la única alerta.
const expectFooterAlert = async (text: RegExp | string) => {
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(text);
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(alert.querySelector("svg")).not.toBeNull();
  return alert;
};

describe("AdminFunds: errores del alta", () => {
  it("409 de tope de pilotos: un solo aviso en el pie del diálogo, con el enlace", async () => {
    postBehavior = () => json({ error: "La suma de topes pasaría a 30 y el límite total es 20.", code: "pilot_cap_exceeded" }, 409);
    renderPage();
    await createFund();
    const alert = await expectFooterAlert("La suma de topes pasaría a 30");
    expect(alert.querySelector("a")).toHaveAttribute("href", "/admin/plans?block=seats");
  });

  it("500 sin texto legible: dice que no se pudo confirmar, no 'revisa los datos'", async () => {
    postBehavior = () => json({ error: "internal" }, 500);
    renderPage();
    await createFund();
    const alert = await expectFooterAlert(UNCONFIRMED_CHANGE_MESSAGE);
    expect(alert).not.toHaveTextContent("Revisa los datos");
  });

  it("400 sin texto legible conserva el mensaje de datos", async () => {
    postBehavior = () => json({ error: "bad" }, 400);
    renderPage();
    await createFund();
    await expectFooterAlert("Revisa los datos y prueba de nuevo");
  });

  it("sin conexión: muestra el aviso de red en el formulario, no declara éxito y refresca la lista", async () => {
    postBehavior = () => {
      throw new TypeError("network");
    };
    renderPage();
    await screen.findByText("Fondo Norte");
    const before = listCalls;
    await createFund();
    await expectFooterAlert(/No pudimos confirmar si se logró crear el fondo/);
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });

  it("un error de red reemplaza al 409 anterior y quita el enlace", async () => {
    postBehavior = () => json({ error: "La suma de topes pasaría a 30 y el límite total es 20.", code: "pilot_cap_exceeded" }, 409);
    renderPage();
    await createFund();
    await expectFooterAlert("La suma de topes");
    postBehavior = () => {
      throw new TypeError("network");
    };
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/No pudimos confirmar/));
    expect(screen.getByRole("alert")).not.toHaveTextContent("La suma de topes");
    expect(screen.queryByRole("link", { name: "Abrir el límite (pestaña nueva)" })).toBeNull();
  });
});

describe("AdminFunds: botones de la fila", () => {
  it("Editar nombra al fondo en su aria-label", async () => {
    postBehavior = () => json({});
    renderPage();
    expect(await screen.findByRole("button", { name: "Editar Fondo Norte" })).toBeInTheDocument();
  });
});
