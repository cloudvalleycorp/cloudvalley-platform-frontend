import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminRoadmap from "@/pages/AdminRoadmap";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useRoadmapCatalogMutations", () => ({
  useRoadmapCatalogMutations: () => ({ upsertPillar: vi.fn(), deletePillar: vi.fn(), upsertTask: vi.fn(), deleteTask: vi.fn() }),
}));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const pillar = { id: "p1", name: "Legal", weight: 1, order_index: 0, scope: "global", target_startup_ids: null };
const task = (n: number) => ({ id: `t${n}`, pillar_id: "p1", title: `Tarea ${n}`, criticality: "high", requires_doc: false, requires_report: false, order_index: n, scope: "global", target_startup_ids: null });
afterEach(() => vi.restoreAllMocks());

function renderPage(catalog: Response | (() => Response)) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    if (String(u).includes("list-companies")) return json({ companies: [] });
    return typeof catalog === "function" ? catalog() : catalog;
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminRoadmap />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AUD-433: el catálogo que no carga no se muestra como vacío", () => {
  it("un 500 muestra el error con Reintentar, no 'No hay pilares todavía'", async () => {
    renderPage(() => json({}, 500));
    expect(await screen.findByText("No pudimos cargar el catálogo de tareas.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByText("No hay pilares todavía.")).not.toBeInTheDocument();
  });
});

describe("AUD-433: sin la lista de startups no se guarda un alcance (vacío significaría 'todas')", () => {
  function renderWithCompanies(companies: () => Response) {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      if (String(u).includes("list-companies")) return companies();
      return json({ pillars: [pillar], tasks: [] });
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <AdminRoadmap />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }
  const saveButton = () => screen.getByRole("button", { name: "Guardar" });

  it("si falla la carga: Guardar deshabilitado y Reintentar, que lo rehabilita al recuperarse", async () => {
    let ok = false;
    renderWithCompanies(() => (ok ? json({ companies: [{ company_id: "c1", name: "Alfa" }] }) : json({}, 500)));
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo pilar/ }));
    expect((await screen.findAllByText(/No pudimos cargar las startups/)).length).toBeGreaterThan(0);
    expect(saveButton()).toBeDisabled();
    ok = true;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Alfa")).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it("al EDITAR un pilar con la lista caída, Guardar sigue habilitado (el alcance ya viene cargado)", async () => {
    renderWithCompanies(() => json({}, 500));
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    expect((await screen.findAllByText(/No pudimos cargar las startups/)).length).toBeGreaterThan(0);
    expect(saveButton()).toBeEnabled();
  });

  it("con la lista cargada y vacía, Guardar sigue habilitado", async () => {
    renderWithCompanies(() => json({ companies: [] }));
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo pilar/ }));
    expect(await screen.findByText(/Todavía no hay startups para elegir/)).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });
});

describe("AUD-434: borrar un pilar dice cuántas tareas se van", () => {
  it("la confirmación muestra el conteo", async () => {
    renderPage(() => json({ pillars: [pillar], tasks: [task(1), task(2), task(3)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar Legal" }));
    const dialog = await screen.findByRole("alertdialog");
    // El servidor solo desactiva el pilar: sus tareas siguen en el Roadmap, y el texto no promete lo contrario.
    expect(dialog).toHaveTextContent("Sus 3 tareas no se borran y siguen en el Roadmap de las startups");
    expect(dialog).not.toHaveTextContent("junto con");
  });
});
