import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Roadmap from "@/pages/Roadmap";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "user", company_id: "c1", user_id: "u1" }),
}));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("@/hooks/useDocuments", () => ({ useDocuments: () => ({ createAndUpload: vi.fn(), uploadFile: vi.fn() }) }));
vi.mock("@/hooks/useDocumentFolders", () => ({ useDocumentFolders: () => ({ tree: [], createFolder: vi.fn() }) }));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn() }) }));
vi.mock("@/components/roadmap/AddRoadmapTaskDialog", () => ({ AddRoadmapTaskDialog: () => null }));
vi.mock("@/components/roadmap/RoadmapTaskDetailSheet", () => ({ RoadmapTaskDetailSheet: ({ task }: { task: { title: string } | null }) => (task ? <p>detalle: {task.title}</p> : null) }));
vi.mock("@/components/dataRoom/FolderPickerDialog", () => ({ FolderPickerDialog: () => null }));
const roadmap = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => roadmap.v }));

function LoginProbe() {
  const loc = useLocation();
  return <div>login:{loc.pathname + loc.search}</div>;
}

const renderPage = (url = "/roadmap") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/roadmap" element={<><Roadmap /><LoginProbe /></>} />
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  roadmap.v = { pillars: [], tasks: [], readinessScore: 0, loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn(), reload: vi.fn() };
});

describe("Roadmap: errores de carga", () => {
  it("con un 500 muestra el aviso con Reintentar y no 'Todavía no hay tareas'", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tu roadmap");
    expect(screen.queryByText("Todavía no hay tareas en tu roadmap.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(roadmap.v.retry).toHaveBeenCalledTimes(1);
  });

  it("con un fallo de red también avisa", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: null };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tu roadmap");
  });

  it("con un 403 dice que falta permiso, no que es un error técnico", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: 403 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu usuario no tiene permiso");
  });

  it("con un 401 va a login conservando el destino", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: 401 };
    renderPage();
    expect(screen.getByText(/login:\/login\?next=%2Froadmap/)).toBeInTheDocument();
  });

  it("sin errores y sin tareas sigue el estado vacío", () => {
    renderPage();
    expect(screen.getByText("Todavía no hay tareas en tu roadmap.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Roadmap: el detalle de una tarea vive en ?task= (M32)", () => {
  const task = { startup_task_id: "st1", task_id: "t1", title: "Subir el deck", status: "pending", pillar_id: "p1", requested_by_user_id: null, document_id: null };
  beforeEach(() => {
    roadmap.v = { ...roadmap.v, pillars: [{ id: "p1", name: "Pilar", order_index: 0 }], tasks: [task] };
  });

  it("abre el detalle de la tarea del enlace", () => {
    renderPage("/roadmap?task=st1");
    expect(screen.getByText("detalle: Subir el deck")).toBeInTheDocument();
  });

  it("una tarea inexistente no deja la pantalla en blanco y limpia la URL", () => {
    renderPage("/roadmap?task=nope");
    expect(screen.queryByText(/detalle:/)).not.toBeInTheDocument();
    expect(screen.getByText(/login:\/roadmap$/)).toBeInTheDocument();
  });
});
