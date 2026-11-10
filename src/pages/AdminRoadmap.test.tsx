import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminRoadmap from "@/pages/AdminRoadmap";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useRoadmapCatalog", () => ({
  useRoadmapCatalog: () => ({
    pillars: [{ id: "p1", name: "Legal", weight: 1, order_index: 0, scope: "global", target_startup_ids: null }],
    tasks: [],
    loading: false,
    reload: vi.fn(),
  }),
}));
vi.mock("@/hooks/useRoadmapCatalogMutations", () => ({
  useRoadmapCatalogMutations: () => ({ upsertPillar: vi.fn(), deletePillar: vi.fn(), upsertTask: vi.fn(), deleteTask: vi.fn() }),
}));

function renderPage() {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ companies: [] }), { status: 200 }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AdminRoadmap />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AdminRoadmap: etiquetas asociadas a sus campos (D-12)", () => {
  it("el diálogo de pilar encuentra sus campos por etiqueta", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Nuevo pilar/ }));
    for (const label of ["Nombre", "Peso", "Orden"]) expect(screen.getByLabelText(label)).toBeInTheDocument();
  });

  it("el diálogo de tarea encuentra sus campos por etiqueta", () => {
    renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: /Nueva tarea/ })[0]);
    for (const label of ["Título", "Descripción", "Por qué importa", "Cómo hacerlo"]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText(/Etapa requerida/)).toBeInTheDocument();
    expect(screen.getByLabelText("Pilar")).toBeInTheDocument();
    expect(screen.getByLabelText("Criticidad")).toBeInTheDocument();
  });
});
