import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { NoMembershipScreen } from "@/components/NoMembershipScreen";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const refreshSession = vi.hoisted(() => vi.fn(async () => true));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/hooks/useSessionPoll", () => ({ useSessionPoll: () => {} }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let create: (body: Record<string, unknown>) => Response;
let createCalls: { url: string; body: Record<string, unknown> }[];

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderIt = (role: "user" | "investor") =>
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Where />
      <Routes>
        <Route path="/dashboard" element={<NoMembershipScreen role={role} email="a@b.c" />} />
        <Route path="/overview" element={<NoMembershipScreen role={role} email="a@b.c" />} />
        <Route path="/onboarding" element={<div>onboarding</div>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  createCalls = [];
  create = () => json({ company_id: "c1" }, 201);
  auth.v = { company_id: null, fund_id: null, can_create: null, refreshSession };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    if (init?.method === "POST" && JSON.parse(String(init.body ?? "{}")).action === "create_own") {
      const body = JSON.parse(String(init.body));
      createCalls.push({ url: String(u), body });
      return create(body);
    }
    if (String(u).includes("list-my-invitations")) return json({ invitations: [] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

describe("NoMembershipScreen: texto y orden de las opciones", () => {
  it("ya no dice que las organizaciones se dan de alta solo con el equipo", () => {
    renderIt("user");
    expect(document.body.textContent).not.toMatch(/se dan de alta con el equipo/);
  });

  it("registro cerrado (can_create null): sin botón de crear, 'Unirme con un código' primero y un solo contacto", () => {
    renderIt("user");
    expect(screen.queryByRole("button", { name: /Crear mi/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "Aún no tienes una startup" })).toBeInTheDocument();
    const buttons = screen.getAllByRole("button").map((b) => b.textContent);
    expect(buttons[0]).toBe("Unirme con un código");
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("Escríbenos");
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("mailto:team@cloudvalley.vc"));
  });

  it("startup con can_create=startup: 'Unirme con un código' va antes que 'Crear mi startup'", () => {
    auth.v = { ...auth.v, can_create: "startup" };
    renderIt("user");
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels.indexOf("Unirme con un código")).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf("Unirme con un código")).toBeLessThan(labels.indexOf("Crear mi startup"));
    expect(screen.queryByTestId("registration-closed")).toBeNull();
  });

  it("el fondo ofrece 'Crear mi fondo' y nunca 'Crear mi startup'", () => {
    auth.v = { ...auth.v, can_create: "fund" };
    renderIt("investor");
    expect(screen.getByRole("button", { name: "Unirme con un código" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear mi fondo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear mi startup" })).toBeNull();
  });

  it("un can_create que no corresponde al rol (startup para un investor) no ofrece crear nada", () => {
    auth.v = { ...auth.v, can_create: "startup" };
    renderIt("investor");
    expect(screen.queryByRole("button", { name: /Crear mi/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "Aún no tienes un fondo" })).toBeInTheDocument();
  });
});

describe("Crear mi startup / fondo: confirmación previa y llamada", () => {
  const open = async (label: string) => {
    fireEvent.click(screen.getByRole("button", { name: label }));
    return screen.findByRole("dialog");
  };

  it("pide el nombre, muestra la confirmación irreversible y recién entonces llama al servidor", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    renderIt("user");
    const dialog = await open("Crear mi startup");
    const next = within(dialog).getByRole("button", { name: "Revisar y confirmar" });
    expect(next).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Nombre de la startup"), { target: { value: "  Maritos  " } });
    fireEvent.click(next);
    expect(createCalls).toHaveLength(0);
    expect(dialog).toHaveTextContent("Vas a crear la startup Maritos.");
    expect(dialog).toHaveTextContent("Tu startup empieza con el plan Basic");
    expect(dialog).not.toHaveTextContent(/prueba|7 días|fecha|vence|termina|sin costo/i);
    expect(dialog).toHaveTextContent("no podrás crear otra");
    expect(dialog).not.toHaveTextContent(/gratis|USD|\$/i);
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    await waitFor(() => expect(createCalls).toHaveLength(1));
    expect(createCalls[0].body).toEqual({ action: "create_own", name: "Maritos", confirm: true });
    expect(createCalls[0].url).toContain("manage-companies");
    await waitFor(() => expect(refreshSession).toHaveBeenCalled());
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });

  it("fondo: usa manage-funds y el texto de plan pendiente", async () => {
    auth.v = { ...auth.v, can_create: "fund" };
    renderIt("investor");
    const dialog = await open("Crear mi fondo");
    fireEvent.change(within(dialog).getByLabelText("Nombre del fondo"), { target: { value: "Fondo Norte" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    expect(dialog).toHaveTextContent("Vas a crear el fondo Fondo Norte. Quedará pendiente de plan hasta que el equipo de CloudValley lo active");
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear fondo" }));
    await waitFor(() => expect(createCalls).toHaveLength(1));
    expect(createCalls[0].url).toContain("manage-funds");
  });

  it("'Volver' regresa al nombre sin crear nada", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    renderIt("user");
    const dialog = await open("Crear mi startup");
    fireEvent.change(within(dialog).getByLabelText("Nombre de la startup"), { target: { value: "Maritos" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Volver" }));
    expect(within(dialog).getByLabelText("Nombre de la startup")).toHaveValue("Maritos");
    expect(createCalls).toHaveLength(0);
  });

  it("registro cerrado en el servidor (403 self_signup_disabled): lo explica y no entra a ningún lado", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    create = () => json({ error: "x", code: "self_signup_disabled" }, 403);
    renderIt("user");
    const dialog = await open("Crear mi startup");
    fireEvent.change(within(dialog).getByLabelText("Nombre de la startup"), { target: { value: "Maritos" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("El registro está cerrado por ahora");
    // H-17: un 403 puede ser un alta anterior cuya sesión no se refrescó, así que se confirma contra la sesión; sin empresa, sigue cerrado.
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("where").textContent).toBe("/dashboard");
  });

  it("un nombre repetido (409 company_name_taken) vuelve al paso del nombre con el mensaje del servidor", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    create = () => json({ error: "Ya existe una startup con ese nombre", code: "company_name_taken" }, 409);
    renderIt("user");
    const dialog = await open("Crear mi startup");
    fireEvent.change(within(dialog).getByLabelText("Nombre de la startup"), { target: { value: "Maritos" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Ya existe una startup con ese nombre. Prueba con otro.");
    expect(within(dialog).getByLabelText("Nombre de la startup")).toBeInTheDocument();
  });

  it("sesión vencida (401) lleva a login", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    create = () => json({ error: "x" }, 401);
    renderIt("user");
    const dialog = await open("Crear mi startup");
    fireEvent.change(within(dialog).getByLabelText("Nombre de la startup"), { target: { value: "Maritos" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalledTimes(1));
  });

  it("doble clic en confirmar crea una sola vez", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    renderIt("user");
    const dialog = await open("Crear mi startup");
    fireEvent.change(within(dialog).getByLabelText("Nombre de la startup"), { target: { value: "Maritos" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    const confirm = within(dialog).getByRole("button", { name: "Crear startup" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(createCalls).toHaveLength(1));
  });

  it("si la sesión no se puede refrescar, lo dice y no navega", async () => {
    auth.v = { ...auth.v, can_create: "startup", refreshSession: vi.fn(async () => false) };
    renderIt("user");
    const dialog = await open("Crear mi startup");
    fireEvent.change(within(dialog).getByLabelText("Nombre de la startup"), { target: { value: "Maritos" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("no pudimos actualizar tu sesión");
    expect(screen.getByTestId("where").textContent).toBe("/dashboard");
  });
});

describe("Crear mi startup / fondo: errores del contrato real y fecha del servidor", () => {
  const fill = async (label: string, field: string, name: string) => {
    fireEvent.click(screen.getByRole("button", { name: label }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(field), { target: { value: name } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar y confirmar" }));
    return dialog;
  };

  it("tras crear la startup avisa que empieza con Basic, sin fecha de fin ni prueba", async () => {
    const { toast } = await import("sonner");
    const spy = vi.spyOn(toast, "success").mockImplementation(() => "t");
    auth.v = { ...auth.v, can_create: "startup" };
    renderIt("user");
    const dialog = await fill("Crear mi startup", "Nombre de la startup", "Maritos");
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith("Creamos tu startup. Empieza con el plan Basic."));
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });

  it("409 de solicitud pendiente: texto fijo, sin 'Cancelar mi solicitud', y no navega", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    create = () => json({ error: "otro texto", code: "pending_membership_request" }, 409);
    renderIt("user");
    const dialog = await fill("Crear mi startup", "Nombre de la startup", "Maritos");
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Tienes una solicitud de unión pendiente. Espera su respuesta o escribe a team@cloudvalley.vc.");
    expect(document.body.textContent).not.toMatch(/Cancelar mi solicitud/);
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("409 plan_grant_unavailable: ofrece crear con Basic tras confirmar", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    create = () => json({ error: "x", code: "plan_grant_unavailable" }, 409);
    renderIt("user");
    const dialog = await fill("Crear mi startup", "Nombre de la startup", "Maritos");
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    expect(await within(dialog).findByRole("button", { name: "Crear con Basic" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent("se descarta el plan acordado");
  });

  it("fondo con nombre repetido (409 fund_name_taken) vuelve al nombre", async () => {
    auth.v = { ...auth.v, can_create: "fund" };
    create = () => json({ error: "x", code: "fund_name_taken" }, 409);
    renderIt("investor");
    const dialog = await fill("Crear mi fondo", "Nombre del fondo", "Fondo Norte");
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear fondo" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Ya existe un fondo con ese nombre. Prueba con otro.");
    expect(within(dialog).getByLabelText("Nombre del fondo")).toBeInTheDocument();
  });

  it("429 y 503 se muestran sin salir de la confirmación y permiten reintentar", async () => {
    auth.v = { ...auth.v, can_create: "startup" };
    create = () => json({ error: "x", code: "rate_limited" }, 429);
    renderIt("user");
    const dialog = await fill("Crear mi startup", "Nombre de la startup", "Maritos");
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear startup" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("demasiados intentos");
    expect(within(dialog).getByRole("button", { name: "Crear startup" })).toBeEnabled();
  });
});
