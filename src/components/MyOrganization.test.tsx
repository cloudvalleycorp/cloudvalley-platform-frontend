import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MyOrganization } from "./MyOrganization";

const auth = vi.hoisted(() => ({
  value: { role: "user", company_id: "c1", refreshSession: vi.fn() } as Record<string, unknown>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useImageUpload", () => ({ useImageUpload: () => ({ upload: vi.fn(), uploading: false }) }));

const startup = vi.hoisted(() => ({
  value: { logo_url: null, vertical: null, linkedin_url: null, website_url: null } as Record<string, unknown>,
}));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: startup.value, refetch: vi.fn() }) }));

const org = {
  type: "company",
  id: "c1",
  name: "Maritos",
  join_code: "ABC123",
  is_owner: true,
  industry: "",
  website: "",
  target_raise_usd: null,
  cohort_number: null,
  cohort_year: null,
};

const fetchMock = vi.fn();

describe("MyOrganization", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => org });
    vi.stubGlobal("fetch", fetchMock);
    auth.value = { role: "user", company_id: "c1", refreshSession: vi.fn() };
    startup.value = { logo_url: null, vertical: null, linkedin_url: null, website_url: null };
  });
  afterEach(() => vi.unstubAllGlobals());

  it("una sola tarjeta con nombre, código y detalles, sin dos títulos 'Mi startup' y 'Startup'", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    expect(screen.getAllByRole("heading", { level: 2, name: /^Mi startup$/ })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 3, name: /Detalles de la startup/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar código ABC123/ })).toBeInTheDocument();
  });

  it("la edición conserva las etiquetas normalizadas: Sitio web, Sitio web público, LinkedIn", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
    expect(screen.getByLabelText("Sitio web")).toBeInTheDocument();
    expect(screen.getByLabelText("Sitio web público")).toBeInTheDocument();
    expect(screen.getByLabelText("LinkedIn")).toBeInTheDocument();
    expect(screen.queryByLabelText("Número de cohort")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Nº de cohort/)).not.toBeInTheDocument();
  });

  it("sin datos no hay ocho filas 'Completar': un único botón abre la edición", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    expect(screen.queryByRole("button", { name: /^Completar (Industria|Vertical|Sitio|LinkedIn|Objetivo|Cohort)/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Sin completar")).not.toBeInTheDocument();
    expect(screen.queryByText("—")).not.toBeInTheDocument();
    const unico = screen.getAllByRole("button", { name: "Completar datos de la startup" });
    expect(unico).toHaveLength(1);
    fireEvent.click(unico[0]);
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
  });

  it("solo muestra los campos con dato y 'Sitio web' una sola vez (el público)", async () => {
    startup.value = { logo_url: null, vertical: null, linkedin_url: null, website_url: "https://maritos.com" };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, industry: "Fintech", website: "https://viejo.com" }) });
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Fintech");
    expect(screen.getAllByText("Sitio web")).toHaveLength(1);
    expect(screen.queryByText("Sitio web público")).not.toBeInTheDocument();
    expect(screen.getByText("https://maritos.com")).toBeInTheDocument();
    expect(screen.queryByText("LinkedIn")).not.toBeInTheDocument();
    expect(screen.queryByText("Vertical")).not.toBeInTheDocument();
  });

  it("quien no es dueño no ve botón de completar ni filas vacías", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, is_owner: false }) });
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    expect(screen.queryByRole("button", { name: /Completar/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Sin completar")).not.toBeInTheDocument();
  });

  it("los datos completos se muestran tal cual", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ...org, industry: "Fintech", cohort_number: 3, cohort_year: 2026, target_raise_usd: 500000 }),
    });
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Fintech");
    expect(screen.queryByText("#3 · 2026")).not.toBeInTheDocument();
  });

  it("el texto no usa guiones largos", async () => {
    const { container } = render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    expect(container.textContent).not.toContain("—");
  });

  it("al invitar avisa solo lo que está encendido en los permisos del equipo (D73)", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, member_permissions: { edit_values: true, publish: false } }) });
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    expect(await screen.findByText(/También va a poder corregir valores cargados\./)).toBeInTheDocument();
    expect(screen.queryByText(/publicar y enviar reportes al fondo\./)).not.toBeInTheDocument();
  });

  it("con los permisos apagados dice que corregir y publicar quedan en manos del dueño", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, member_permissions: { edit_values: false, publish: false } }) });
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    expect(await screen.findByText(/queda en tus manos/)).toBeInTheDocument();
  });
});

describe("MyOrganization: fallos (AUD-537, AUD-538)", () => {
  beforeEach(() => {
    auth.value = { role: "user", company_id: "c1", refreshSession: vi.fn() };
    startup.value = { logo_url: null, vertical: null, linkedin_url: null, website_url: null };
  });
  afterEach(() => vi.unstubAllGlobals());

  it("AUD-537: si la carga inicial falla muestra el error con reintento, no un esqueleto eterno", async () => {
    const f = vi.fn().mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }).mockResolvedValue({ ok: true, status: 200, json: async () => org });
    vi.stubGlobal("fetch", f);
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Maritos")).toBeInTheDocument();
  });

  it("AUD-538: regenerar el código con la red caída no dice que se regeneró", async () => {
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === "POST") throw new Error("red");
      return { ok: true, status: 200, json: async () => org };
    });
    vi.stubGlobal("fetch", f);
    const { toast } = await import("sonner");
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    fireEvent.click(screen.getByRole("button", { name: /Regenerar/ }));
    const confirm = screen.getAllByRole("button", { name: /Regenerar/ }).pop()!;
    fireEvent.click(confirm);
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("No se pudo regenerar el código")));
    expect(toast.success).not.toHaveBeenCalledWith("Código regenerado");
  });
});

describe("AUD-091: invitar por correo no muestra el error crudo del servidor", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    auth.value = { role: "user", company_id: "c1", refreshSession: vi.fn() };
  });
  afterEach(() => vi.unstubAllGlobals());

  it("un 500 con texto interno muestra un texto propio", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("invite")
        ? { ok: false, status: 500, json: async () => ({ error: "INTERNAL_TRACE_xyz" }), clone() { return this; } }
        : { ok: true, status: 200, json: async () => org },
    );
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    const input = screen.getByLabelText(/correo/i);
    fireEvent.change(input, { target: { value: "persona@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: /Invitar por correo/ }));
    expect(await screen.findByText(/No pudimos enviar la invitación/)).toBeInTheDocument();
    expect(screen.queryByText(/INTERNAL_TRACE_xyz/)).toBeNull();
  });
});

describe("MyOrganization: áreas táctiles y nombre largo", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, name: "Un nombre de startup muy largo ".repeat(4) }) });
    vi.stubGlobal("fetch", fetchMock);
    auth.value = { role: "user", company_id: "c1", refreshSession: vi.fn() };
  });
  afterEach(() => vi.unstubAllGlobals());

  it("los controles chicos llevan hit-target y el campo de correo usa control-h sin un alto fijo", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText(/Un nombre de startup muy largo/);
    for (const name of ["Editar nombre", "Copiar código ABC123", "Regenerar", "Compartir enlace de invitación"]) {
      const el = screen.getByRole("button", { name }) ;
      expect(el.className, name).toContain("hit-target");
    }
    const email = screen.getByLabelText("Correo de la persona a invitar");
    expect(email.className).toContain("control-h");
    expect(email.className).not.toContain("h-btn-md");
  });

  it("el nombre largo parte en líneas en vez de cortarse con puntos suspensivos", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    const name = await screen.findByText(/Un nombre de startup muy largo/);
    expect(name.className).toContain("min-w-0");
    expect(name.className).toContain("break-words");
    expect(name.className).not.toContain("truncate");
  });
});
