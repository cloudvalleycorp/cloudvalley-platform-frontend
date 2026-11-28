import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FundProfile from "@/pages/FundProfile";
import { StartupDescriptionSection } from "@/components/profile/StartupDescriptionSection";
import { fetchCounterpartProfile, ProfileError } from "@/lib/counterpartProfile";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/WrongRoleScreen", () => ({ WrongRoleScreen: () => <p>sin acceso</p> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fundProfile = (over: Record<string, unknown> = {}) => ({
  counterpart_type: "fund",
  profile: {
    name: "Fondo Norte", logo_url: null, vertical: "Seed B2B", description: "Invertimos en startups de software.\nSegunda línea.",
    website_url: "https://norte.vc", linkedin_url: "https://linkedin.com/company/norte", connected_since: "2026-09-10T12:00:00Z", ...over,
  },
});
let response: () => Response;
let qc: QueryClient;

function Probe() {
  const l = useLocation();
  return <p data-testid="loc">{`${l.pathname}${l.search}`}</p>;
}
const renderAt = (path = "/funds/f1") =>
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Probe />
        <Routes>
          <Route path="/funds/:fund_id" element={<FundProfile />} />
          <Route path="/conexiones" element={<p>pantalla de conexiones</p>} />
          <Route path="/login" element={<p>pantalla de login</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  qc = new QueryClient();
  auth.v = { user: { id: "u" }, loading: false, role: "user", company_id: "c1" };
  response = () => json(fundProfile());
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => response());
});
afterEach(() => vi.restoreAllMocks());

describe("/funds/:fund_id: guardia de rol", () => {
  it.each(["investor", "admin"])("un %s ve la explicación de acceso y no se pide ningún perfil", (role) => {
    auth.v = { ...auth.v, role };
    renderAt();
    expect(screen.getByText("sin acceso")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("sin sesión va a login conservando el destino", async () => {
    auth.v = { user: null, loading: false, role: null };
    renderAt("/funds/f1");
    await screen.findByText("pantalla de login");
    expect(screen.getByTestId("loc")).toHaveTextContent("/login?next=%2Ffunds%2Ff1");
  });
});

describe("/funds/:fund_id: perfil", () => {
  it("muestra nombre, tesis, descripción como texto, enlaces seguros y desde cuándo", async () => {
    renderAt();
    expect(await screen.findByRole("heading", { name: "Fondo Norte" })).toBeInTheDocument();
    expect(screen.getByText("Seed B2B")).toBeInTheDocument();
    expect(screen.getByTestId("profile-description")).toHaveTextContent("Invertimos en startups de software.");
    const site = screen.getByRole("link", { name: /norte\.vc/ });
    expect(site).toHaveAttribute("href", "https://norte.vc");
    expect(site).toHaveAttribute("rel", "noopener noreferrer");
    expect(site).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "LinkedIn de Fondo Norte" })).toBeInTheDocument();
    expect(screen.getByText("Conectados desde").nextSibling).toHaveTextContent("10 de septiembre de 2026");
  });

  it("pide el perfil con counterpart_id, con sesión y sin caché del navegador", async () => {
    renderAt("/funds/f1");
    await screen.findByText("Fondo Norte");
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toMatch(/\/get-counterpart-profile\?counterpart_id=f1$/);
    expect(init).toMatchObject({ credentials: "include", cache: "no-store" });
  });

  it("una descripción con HTML se muestra como texto, sin interpretarse", async () => {
    response = () => json(fundProfile({ description: "<img src=x onerror=alert(1)> <b>hola</b>" }));
    const { container } = renderAt();
    await screen.findByText(/<img src=x onerror=alert\(1\)>/);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });

  it("un enlace que no es http(s) no se renderiza", async () => {
    response = () => json(fundProfile({ website_url: "javascript:alert(1)", linkedin_url: "data:text/html,x" }));
    renderAt();
    await screen.findByText("Fondo Norte");
    expect(screen.queryByRole("link", { name: /alert|LinkedIn/ })).not.toBeInTheDocument();
  });

  it("una descripción larga se recorta con 'Ver más' accesible", async () => {
    response = () => json(fundProfile({ description: "a ".repeat(300) }));
    renderAt();
    const more = await screen.findByRole("button", { name: "Ver más" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(screen.getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
  });

  it("perfil incompleto: lo dice sin pedir nada a la startup", async () => {
    response = () => json(fundProfile({ description: null, vertical: null, website_url: null, linkedin_url: null }));
    renderAt();
    expect(await screen.findByText("El fondo todavía no cargó su descripción.")).toBeInTheDocument();
    expect(screen.queryByText("—")).not.toBeInTheDocument();
  });

  it("mientras carga muestra el esqueleto con aria-busy", () => {
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
    const { container } = renderAt();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
});

describe("/funds/:fund_id: errores", () => {
  it("404 profile_unavailable: un solo mensaje, sin reintento y con salida a Conexiones", async () => {
    response = () => json({ error: "Perfil no disponible", code: "profile_unavailable" }, 404);
    renderAt();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/No pudimos mostrar este perfil\.\s*Puede que la conexión ya no esté activa\./);
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Volver a Conexiones" })[0]);
    await screen.findByText("pantalla de conexiones");
  });

  it("cualquier otro 404 es un error del servicio con reintento, no 'perfil no disponible'", async () => {
    response = () => json({ message: "Not Found" }, 404);
    renderAt();
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    expect(alert).toHaveTextContent("No pudimos cargar el perfil.");
    expect(alert).not.toHaveTextContent("la conexión ya no esté activa");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("429 pide esperar y permite reintentar", async () => {
    response = () => json({}, 429);
    renderAt();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Se hicieron demasiadas consultas en poco tiempo\.\s*Espera un momento y vuelve a intentarlo\./);
    response = () => json(fundProfile());
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("heading", { name: "Fondo Norte" })).toBeInTheDocument();
  });

  it("sin red lo dice y permite reintentar", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.mocked(fetch).mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    renderAt();
    expect(await screen.findByRole("alert")).toHaveTextContent(/No hay conexión a internet\.\s*Revisa tu conexión y vuelve a intentarlo./);
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("5xx: error del servicio con reintento y sin datos", async () => {
    response = () => json({}, 500);
    renderAt();
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("No pudimos cargar el perfil.");
    expect(screen.queryByRole("heading", { name: "Fondo Norte" })).not.toBeInTheDocument();
  });

  it("401 lleva a login", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, pathname: "/funds/f1", search: "" });
    response = () => json({}, 401);
    renderAt();
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(String(assign.mock.calls[0][0])).toContain("/login");
    vi.unstubAllGlobals();
  });
});

describe("/funds/:fund_id: detectar la desconexión", () => {
  it("al enfocar la pestaña vuelve a pedir el perfil y, si la conexión se cortó, deja de mostrarlo", async () => {
    renderAt();
    await screen.findByRole("heading", { name: "Fondo Norte" });
    response = () => json({ error: "Perfil no disponible", code: "profile_unavailable" }, 404);
    window.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No pudimos mostrar este perfil."));
    expect(screen.queryByRole("heading", { name: "Fondo Norte" })).not.toBeInTheDocument();
    expect(screen.queryByText("Seed B2B")).not.toBeInTheDocument();
  });

  it("la consulta no se guarda en caché (staleTime 0, gcTime 0)", async () => {
    renderAt();
    await screen.findByText("Fondo Norte");
    const q = qc.getQueryCache().find({ queryKey: ["counterpart-profile", "f1"] })!;
    expect(q.options.gcTime).toBe(0);
    expect((q.options as { staleTime?: number }).staleTime).toBe(0);
  });
});

describe("fetchCounterpartProfile", () => {
  it("clasifica los errores por tipo", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(json({ code: "profile_unavailable" }, 404));
    await expect(fetchCounterpartProfile("x")).rejects.toMatchObject({ kind: "unavailable" });
    vi.mocked(fetch).mockResolvedValueOnce(json({}, 403));
    await expect(fetchCounterpartProfile("x")).rejects.toMatchObject({ kind: "forbidden" });
    vi.mocked(fetch).mockResolvedValueOnce(json({}, 200));
    await expect(fetchCounterpartProfile("x")).rejects.toBeInstanceOf(ProfileError);
  });
});

describe("Descripción de la startup en la ficha del fondo", () => {
  it("muestra la descripción como texto y el vacío cuando no hay", async () => {
    response = () => json({ counterpart_type: "company", profile: { name: "Acme", description: "Software para pymes." } });
    const view = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <StartupDescriptionSection companyId="c9" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Software para pymes.")).toBeInTheDocument();
    view.unmount();
    response = () => json({ counterpart_type: "company", profile: { name: "Acme", description: "" } });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <StartupDescriptionSection companyId="c9" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("La startup todavía no cargó su descripción.")).toBeInTheDocument();
  });
});
