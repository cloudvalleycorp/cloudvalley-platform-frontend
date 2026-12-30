import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { GlobalSearch } from "@/components/investor/GlobalSearch";

const portfolio = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const roadmap = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => portfolio.v }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => roadmap.v }));

beforeEach(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
  portfolio.v = { tasks: [], isError: false, errorStatus: null, retry: vi.fn() };
  roadmap.v = { tasks: [], error: false, errorStatus: null, retry: vi.fn() };
});

const renderSearch = (role: "investor" | "user") =>
  render(
    <MemoryRouter initialEntries={["/overview"]}>
      <Routes>
        <Route path="/overview" element={<GlobalSearch open onOpenChange={vi.fn()} companies={[]} role={role} companyId="c1" />} />
        <Route path="/login" element={<div>pantalla de login</div>} />
      </Routes>
    </MemoryRouter>
  );

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

describe("GlobalSearch: error al cargar tareas", () => {
  it("fondo: con un 500 avisa dentro del panel y permite reintentar", () => {
    portfolio.v = { ...portfolio.v, isError: true, errorStatus: 500 };
    renderSearch("investor");
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las tareas");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(portfolio.v.retry).toHaveBeenCalledTimes(1);
  });

  it("startup: con un fallo de red avisa y reintenta con el roadmap", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: null };
    renderSearch("user");
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las tareas");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(roadmap.v.retry).toHaveBeenCalledTimes(1);
  });

  it("un 403 se dice como falta de permiso, sin Reintentar", () => {
    portfolio.v = { ...portfolio.v, isError: true, errorStatus: 403 };
    renderSearch("investor");
    expect(screen.getByRole("alert")).toHaveTextContent("No tienes permiso para ver las tareas");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("un 401 lleva a login", () => {
    const loc = stubLocation("/overview");
    try {
      portfolio.v = { ...portfolio.v, isError: true, errorStatus: 401 };
      renderSearch("investor");
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(loc.assign).toHaveBeenCalledWith("/login?next=%2Foverview");
    } finally { loc.restore(); }
  });

  it("sin error no hay aviso", () => {
    renderSearch("investor");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("GlobalSearch: tareas recortadas (AUD-032)", () => {
  const mk = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ startup_task_id: `t${i}`, title: `Tarea ${i}`, status: "open" }));
  it("startup con 25 tareas abiertas: avisa que se muestran 20 de 25", () => {
    roadmap.v = { ...roadmap.v, tasks: mk(25) };
    renderSearch("user");
    expect(screen.getByText("Se muestran las primeras 20 de 25 tareas. Las demás están en Roadmap.")).toBeInTheDocument();
  });
  it("con 20 o menos no hay aviso", () => {
    roadmap.v = { ...roadmap.v, tasks: mk(20) };
    renderSearch("user");
    expect(screen.queryByText(/Se muestran las primeras/)).not.toBeInTheDocument();
  });
});

describe("GlobalSearch: posición anclada (INV-44)", () => {
  it.each(["investor", "user"] as const)("%s: el panel ancla su borde superior y no se centra en vertical, para crecer solo hacia abajo", (role) => {
    renderSearch(role);
    const dialog = screen.getByRole("dialog");
    const classes = Array.from(dialog.classList);
    expect(classes).toContain("top-header");
    expect(classes).toContain("translate-y-0");
    expect(classes).not.toContain("top-1/2");
    expect(classes).not.toContain("-translate-y-1/2");
  });
});

describe("GlobalSearch: sin caída al abrir (INV-44)", () => {
  it("anula el slide vertical del diálogo centrado: con el top fijo entraba desde arriba de la ventana", () => {
    renderSearch("investor");
    const classes = Array.from(screen.getByRole("dialog").classList);
    expect(classes).toContain("data-[state=open]:!slide-in-from-top-0");
    expect(classes).toContain("data-[state=closed]:!slide-out-to-top-0");
  });
});

describe("GlobalSearch: alto acotado a la ventana (INV-44)", () => {
  // jsdom no calcula layout: se comprueba la regla que limita el alto; la medida en px se hizo en navegador (844x360, 390x500, 1440x600).
  const css = readFileSync(resolve(process.cwd(), "src/components/ui/command.module.css"), "utf8");

  it("el panel no pasa de la ventana menos la barra superior y los márgenes, con tokens", () => {
    expect(css).toMatch(/max-height:\s*calc\(100dvh - var\(--app-header-h\) - var\(--space-8\)\)/);
  });

  it("es una columna: el panel no usa grid y la lista puede encogerse y hacer scroll adentro", () => {
    renderSearch("investor");
    const classes = Array.from(screen.getByRole("dialog").classList);
    expect(classes).toContain("flex");
    expect(classes).toContain("flex-col");
    expect(classes).not.toContain("grid");
    expect(classes.some((c) => c.includes("dialog") && c !== "max-h-dialog")).toBe(true);
    const list = document.querySelector("[cmdk-list]") as HTMLElement;
    expect(list.className).toContain("min-h-0");
    expect(list.className).toContain("max-h-list");
    expect(list.className).toContain("overflow-y-auto");
  });
});

describe("GlobalSearch: Requisitos (INV-17)", () => {
  it("el fondo encuentra Requisitos y la búsqueda vieja 'gestión' (con y sin tilde) sigue llevando a él", () => {
    renderSearch("investor");
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "gestión" } });
    expect(screen.getByRole("option", { name: /Requisitos/ })).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "gestion" } });
    expect(screen.getByRole("option", { name: /Requisitos/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Gestión" })).toBeNull();
  });
});

describe("GlobalSearch del admin (ADM-13)", () => {
  const renderAdmin = () =>
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/admin" element={<GlobalSearch open onOpenChange={vi.fn()} companies={[]} role="admin" companyId={null} />} />
          <Route path="/admin/plans" element={<div>pantalla de ajustes</div>} />
        </Routes>
      </MemoryRouter>
    );

  it("buscar el nombre viejo 'planes y cobros' encuentra Ajustes de la plataforma y lleva a /admin/plans", () => {
    renderAdmin();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "planes y cobros" } });
    const option = screen.getByRole("option", { name: /Ajustes de la plataforma/ });
    fireEvent.click(option);
    expect(screen.getByText("pantalla de ajustes")).toBeInTheDocument();
  });

  it.each([
    ["Ajustes: planes y cobertura Premium", "planes y cobros", "/admin/plans?block=funds"],
    ["Ajustes: IA", "inteligencia artificial", "/admin/plans?block=settings"],
    ["Ajustes: correos y legal", "no volver a escribir", "/admin/plans?block=legal"],
  ])("D205: la entrada '%s' (buscando '%s') navega a %s", (label, query, url) => {
    const Where = () => {
      const l = useLocation();
      return <div data-testid="where">{l.pathname + l.search}</div>;
    };
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/admin" element={<GlobalSearch open onOpenChange={vi.fn()} companies={[]} role="admin" companyId={null} />} />
          <Route path="/admin/plans" element={<Where />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.change(screen.getByRole("combobox"), { target: { value: query } });
    fireEvent.click(screen.getByRole("option", { name: label }));
    expect(screen.getByTestId("where")).toHaveTextContent(url);
  });

  it("no queda un ítem con el nombre viejo y conserva Planes y datos y Catálogo de tareas", () => {
    renderAdmin();
    const names = screen.getAllByRole("option").map((o) => o.textContent);
    expect(names.some((n) => /^Planes y cobros/.test(n ?? ""))).toBe(false);
    expect(names).toEqual(expect.arrayContaining([expect.stringMatching(/Planes y datos/), expect.stringMatching(/Catálogo de tareas/)]));
  });
});

describe("GlobalSearch: errores y nombres repetidos (AUD-344, AUD-345)", () => {
  const renderAdminAt = () =>
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/admin" element={<GlobalSearch open onOpenChange={vi.fn()} companies={[]} role="admin" companyId={null} />} />
          <Route path="/admin/funds/:id" element={<div>ficha del fondo</div>} />
        </Routes>
      </MemoryRouter>
    );

  it("admin: si fallan las listas avisa y Reintentar las vuelve a pedir", async () => {
    let ok = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (!ok) return new Response("{}", { status: 500 });
      const body = String(url).includes("list-funds") ? { funds: [{ fund_id: "f1", name: "Fondo Uno" }] } : String(url).includes("list-users") ? { users: [] } : { companies: [] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAdminAt();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar");
    ok = true;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    const fund = await screen.findByRole("option", { name: /Fondo Uno/ });
    fireEvent.click(fund);
    expect(await screen.findByText("ficha del fondo")).toBeInTheDocument();
  });

  it("dos startups con el mismo nombre aparecen las dos como opciones distintas", () => {
    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <GlobalSearch open onOpenChange={vi.fn()} companies={[{ id: "a", name: "Acme" }, { id: "b", name: "Acme" }]} role="investor" companyId={null} />
      </MemoryRouter>
    );
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Acme" } });
    expect(screen.getAllByRole("option", { name: /Acme/ })).toHaveLength(2);
  });
});
