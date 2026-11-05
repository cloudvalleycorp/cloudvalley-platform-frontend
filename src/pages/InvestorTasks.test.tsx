import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorTasks from "@/pages/InvestorTasks";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, fund_id: "f1", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], email: "a@b.c" }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn() }),
}));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn(), deleting: false }) }));
vi.mock("@/components/roadmap/AddRoadmapTaskDialog", () => ({ AddRoadmapTaskDialog: () => null }));
const tasks = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => tasks.v }));
const pillars = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useRoadmapPillars", () => ({ useRoadmapPillars: () => pillars.v }));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <InvestorTasks />
      </MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  tasks.v = { tasks: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  pillars.v = { pillars: [{ id: "p1" }], isError: false, errorStatus: null, retry: vi.fn() };
});

describe("InvestorTasks: errores", () => {
  it("si falla la lista de tareas muestra el aviso con Reintentar, no 'Sin tareas acá'", () => {
    tasks.v = { ...tasks.v, isError: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las tareas");
    expect(screen.queryByText("Sin tareas acá.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(tasks.v.retry).toHaveBeenCalledTimes(1);
  });

  it("si fallan los pilares avisa con Reintentar", () => {
    pillars.v = { pillars: [], isError: true, errorStatus: 500, retry: vi.fn() };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los pilares");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(pillars.v.retry).toHaveBeenCalledTimes(1);
  });

  it("sin errores y sin tareas sigue el estado vacío", () => {
    renderPage();
    expect(screen.getByText("Sin tareas acá.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
