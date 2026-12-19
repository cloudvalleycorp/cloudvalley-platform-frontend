import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InvestorDataRoom from "@/pages/InvestorDataRoom";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], user_id: "u1" }),
}));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
vi.mock("@/hooks/useDocumentViewTracking", () => ({ useDocumentViewTracking: () => ({ trackOpen: vi.fn() }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({ useSegmentFilter: () => ({ segments: [], selectedSegmentId: null, setSelectedSegmentId: vi.fn() }) }));
const DOC = { id: "d1", name: "Balance", company_id: "c1", company_name: "Acme", created_at: "2026-12-11T12:00:00Z", file_url: "https://x.example/a.pdf", folder_id: null };
const retry = vi.fn();
let main: Record<string, unknown>;
const calls: Array<Record<string, unknown>> = [];
vi.mock("@/hooks/useSharedDocuments", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useSharedDocuments")>();
  return {
    ...actual,
    usePortfolioDocuments: (opts: Record<string, unknown>) => {
      calls.push(opts);
      // La consulta chica de "Subidos recientemente" pide 5 con sort created_at_desc.
      // Como TanStack Query: una consulta desactivada con la misma clave conserva el dato en caché, por eso devuelve igual.
      if (opts.pageSize === 5) return { documents: [{ ...DOC, id: "r1", name: "Reciente" }], total: 1, loading: false, isError: false, errorStatus: null, retry };
      return { documents: [DOC], total: 1, loading: false, isError: false, errorStatus: null, retry, ...main };
    },
  };
});

const main_calls = () => calls.filter((c) => c.pageSize !== 5);
const last = () => main_calls()[main_calls().length - 1];
const renderPage = () => render(<MemoryRouter><InvestorDataRoom /></MemoryRouter>);

beforeEach(() => {
  vi.useFakeTimers();
  calls.length = 0;
  retry.mockClear();
  main = {};
});
afterEach(() => vi.useRealTimers());

describe("InvestorDataRoom: búsqueda y orden en el servidor (INV-35, INV-39)", () => {
  it("el placeholder es corto y el campo recorta a 100 caracteres", () => {
    renderPage();
    const input = screen.getByPlaceholderText("Documento o startup");
    expect(input).toHaveAttribute("maxlength", "100");
  });

  it("la búsqueda se envía como q tras una pausa, no en cada tecla", () => {
    renderPage();
    const input = screen.getByLabelText("Buscar documento");
    fireEvent.change(input, { target: { value: "bal" } });
    fireEvent.change(input, { target: { value: "balance" } });
    expect(last().q).toBe("");
    act(() => { vi.advanceTimersByTime(299); });
    expect(last().q).toBe("");
    act(() => { vi.advanceTimersByTime(2); });
    expect(last().q).toBe("balance");
    expect(main_calls().some((c) => c.q === "bal")).toBe(false);
  });

  it("el filtro del cliente ya no existe: una búsqueda que el servidor responde con la lista muestra esa lista", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Buscar documento"), { target: { value: "zzzz" } });
    act(() => { vi.advanceTimersByTime(400); });
    // El mock del servidor devuelve DOC aunque q no coincida: no se vuelve a filtrar en el cliente.
    expect(screen.queryByText("Ningún documento coincide con tu búsqueda.")).not.toBeInTheDocument();
    expect(screen.getByText("1 resultado")).toBeInTheDocument();
  });

  it("sin coincidencias: vacío de búsqueda, y Quitar búsqueda devuelve el foco al buscador", () => {
    main = { documents: [], total: 0 };
    renderPage();
    expect(screen.getByText("Todavía no hay documentos compartidos.")).toBeInTheDocument();
    const input = screen.getByLabelText("Buscar documento");
    fireEvent.change(input, { target: { value: "zzzz" } });
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.getByText("Ningún documento coincide con tu búsqueda.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar búsqueda" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("el selector de orden ofrece los cuatro valores y envía sort", () => {
    renderPage();
    const select = screen.getByLabelText("Ordenar por");
    expect(Array.from((select as HTMLSelectElement).options).map((o) => [o.value, o.textContent])).toEqual([
      ["created_at_asc", "Más antiguos primero"],
      ["created_at_desc", "Más recientes primero"],
      ["name_asc", "Nombre A a Z"],
      ["name_desc", "Nombre Z a A"],
    ]);
    expect(last().sort).toBe("created_at_asc");
    fireEvent.change(select, { target: { value: "name_desc" } });
    expect(last().sort).toBe("name_desc");
  });

  it("Subidos recientemente sale de la consulta chica del servidor y se oculta con búsqueda u orden elegido", () => {
    renderPage();
    expect(screen.getByText("Subidos recientemente")).toBeInTheDocument();
    expect(calls.some((c) => c.pageSize === 5 && c.sort === "created_at_desc" && c.enabled === true)).toBe(true);
    fireEvent.change(screen.getByLabelText("Ordenar por"), { target: { value: "name_asc" } });
    expect(screen.queryByText("Subidos recientemente")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Ordenar por"), { target: { value: "created_at_asc" } });
    expect(screen.getByText("Subidos recientemente")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar documento"), { target: { value: "bal" } });
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.queryByText("Subidos recientemente")).not.toBeInTheDocument();
  });

  it("el contador usa total del servidor, no lo cargado, y no menciona los primeros 50", () => {
    main = { documents: [DOC], total: 120 };
    renderPage();
    expect(screen.getByRole("status")).toHaveTextContent(/^120 documentos$/);
    expect(document.body.textContent).not.toMatch(/primeros|afina la búsqueda/);
    // Con 120 y páginas de 50 hay tres páginas: la paginación está bajo la lista.
    expect(screen.getByRole("navigation", { name: "Paginación de documentos" })).toHaveTextContent("Página 1 de 3");
  });

  it("un error del servidor (400) se muestra con Reintentar y no como lista vacía", () => {
    main = { documents: [], total: 0, isError: true, errorStatus: 400 };
    renderPage();
    expect(screen.queryByText("Todavía no hay documentos compartidos.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(retry).toHaveBeenCalled();
  });

  it("con una startup elegida no se envían q ni sort", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Startup"), { target: { value: "c1" } });
    expect(last().companyIds).toEqual(["c1"]);
    expect(last().page).toBe(1);
    expect(last().q).toBeUndefined();
    expect(last().sort).toBeUndefined();
    expect(screen.queryByLabelText("Ordenar por")).not.toBeInTheDocument();
  });
});
