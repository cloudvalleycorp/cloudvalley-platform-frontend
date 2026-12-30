import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const readOnly = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => readOnly.v }));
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
  readOnly.v = { readOnly: false, reason: null, explanation: null, writeProps: {} };
  roadmap.v = { tasks: [], loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn(), reload: vi.fn() };
});

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

describe("Roadmap: errores de carga", () => {
  it("con un 500 muestra el aviso con Reintentar y no 'Todavía no hay tareas'", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tus tareas");
    expect(screen.queryByText("Todavía no te han pedido tareas.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(roadmap.v.retry).toHaveBeenCalledTimes(1);
  });

  it("con un fallo de red también avisa", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: null };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tus tareas");
  });

  it("con un 403 dice que falta permiso, no que es un error técnico", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: 403 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu usuario no tiene permiso");
  });

  it("con un 401 va a login conservando el destino", () => {
    const loc = stubLocation("/roadmap");
    try {
      roadmap.v = { ...roadmap.v, error: true, errorStatus: 401 };
      renderPage();
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(loc.assign).toHaveBeenCalledWith("/login?next=%2Froadmap");
    } finally { loc.restore(); }
  });

  it("sin errores y sin tareas sigue el estado vacío", () => {
    renderPage();
    expect(screen.getByText("Todavía no te han pedido tareas.")).toBeInTheDocument();
    expect(screen.getByText(/Aquí verás las tareas que te pida un fondo/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agregar tarea propia" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("en solo lectura el vacío no ofrece el botón y dice cómo destrabarlo", () => {
    readOnly.v = { readOnly: true, reason: null, explanation: "Tu startup está en solo lectura.", writeProps: { disabled: true } };
    renderPage();
    expect(screen.getByText(/Tu startup está en solo lectura/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agregar tarea propia" })).not.toBeInTheDocument();
  });
});

describe("Roadmap: grupo sin pendientes (ADR-0024)", () => {
  const doneMine = { startup_task_id: "m9", task_id: "m9", title: "Lista", status: "done", pillar_id: null, scope: "startup", requested_by_user_id: "u1", document_id: null, criticality: "optional", is_overdue: false, due_date: null, created_at: null };

  it("'Mis tareas' sin pendientes ofrece agregar y no muestra un conteo en cero", () => {
    roadmap.v = { ...roadmap.v, tasks: [doneMine] };
    renderPage();
    expect(screen.getByText(/Hoy no tienes tareas propias pendientes/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Agregar tarea propia" })).toHaveLength(2);
    expect(screen.queryByText(/0 pendientes/)).not.toBeInTheDocument();
  });

  it("un fondo sin pendientes no ofrece botón en el grupo", () => {
    roadmap.v = { ...roadmap.v, tasks: [{ ...doneMine, scope: "fund", fund_id: "fA", fund_name: "Alfa" }] };
    renderPage();
    expect(screen.getByText(/Solo el fondo puede sumarla/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Agregar tarea propia" })).toHaveLength(1);
  });
});

describe("Roadmap: el detalle de una tarea vive en ?task= (M32)", () => {
  const task = { startup_task_id: "st1", task_id: "t1", title: "Subir el deck", status: "pending", pillar_id: null, scope: "startup", requested_by_user_id: "u1", document_id: null, criticality: "recommended", is_overdue: false, due_date: null, created_at: null };
  beforeEach(() => {
    roadmap.v = { ...roadmap.v, tasks: [task] };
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

const mk = (o: Record<string, unknown>) => ({
  startup_task_id: "x", task_id: "x", title: "T", status: "pending", pillar_id: null, criticality: "recommended",
  is_overdue: false, due_date: null, created_at: null, requested_by_user_id: null, document_id: null, ...o,
});

describe("Roadmap: grupos por fondo (D83, D84)", () => {
  beforeEach(() => {
    roadmap.v = {
      ...roadmap.v,
      tasks: [
        mk({ startup_task_id: "a1", title: "Cap table", scope: "fund", fund_id: "fB", fund_name: "Zeta Ventures", requested_by_user_id: "i1", requested_by_name: "Ana" }),
        mk({ startup_task_id: "a2", title: "Deck", scope: "fund", fund_id: "fA", fund_name: "Alfa Capital", requested_by_user_id: "i2", requested_by_name: "Beto" }),
        mk({ startup_task_id: "m1", title: "Mi nota", scope: "startup", requested_by_user_id: "u1" }),
        mk({ startup_task_id: "c1", title: "Catalogo", scope: "admin" }),
      ],
    };
  });

  it("agrupa por fondo con su nombre, después Mis tareas y De CloudValley", () => {
    renderPage();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Alfa Capital", "Zeta Ventures", "Mis tareas", "De CloudValley"]);
  });

  it("la startup no ve lápiz ni tacho en tareas del fondo, y sí en las propias", () => {
    renderPage();
    expect(screen.queryByRole("button", { name: "Editar Cap table" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar tarea Cap table" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar Mi nota" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar tarea Mi nota" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar Catalogo" })).not.toBeInTheDocument();
  });

  it("cumplir una tarea del fondo pide confirmación y recién entonces llama al servidor", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: /Marcar "Cap table" como cumplida/ }));
    expect(roadmap.v.toggleStatus).not.toHaveBeenCalled();
    expect(screen.getByText(/Es definitivo: solo el fondo puede volver a abrirla/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Marcar como cumplida" }));
    await waitFor(() => expect(roadmap.v.toggleStatus).toHaveBeenCalledWith("a1", "done"));
  });

  it("una propia se marca sin confirmación", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: /Marcar "Mi nota" como cumplida/ }));
    await waitFor(() => expect(roadmap.v.toggleStatus).toHaveBeenCalledWith("m1", "done"));
  });

  it("una cumplida del fondo queda bloqueada, con la fecha y colapsada en 'Cumplidas'", () => {
    roadmap.v = {
      ...roadmap.v,
      tasks: [mk({ startup_task_id: "d1", title: "Hecha", status: "done", scope: "fund", fund_id: "fA", fund_name: "Alfa", completed_at: "2026-11-03T15:00:00Z" })],
    };
    renderPage();
    expect(screen.queryByText("Hecha")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cumplidas \(1\)/ }));
    expect(screen.getByText(/Cumplida el 3 de noviembre de 2026/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Solo el fondo puede reabrirla/ })).toBeDisabled();
  });

  it("muestra Readiness solo cuando readiness_applicable no es false", () => {
    roadmap.v = { ...roadmap.v, readinessScore: 72, readinessApplicable: true };
    const { unmount } = renderPage();
    expect(screen.getByText("Readiness 72/100")).toBeInTheDocument();
    unmount();
    roadmap.v = { ...roadmap.v, readinessApplicable: false };
    renderPage();
    expect(screen.queryByText(/Readiness/)).not.toBeInTheDocument();
  });
});
