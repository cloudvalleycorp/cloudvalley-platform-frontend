import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import InvestorDataRoom from "@/pages/InvestorDataRoom";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], user_id: "u1" }),
}));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
vi.mock("@/hooks/useDocumentViewTracking", () => ({ useDocumentViewTracking: () => ({ trackOpen: vi.fn() }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({ useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined }) }));

// AUD-258/165: carga con una startup elegida. Datos sintéticos.
const doc = (id: string, folder: string) => ({
  id, name: `Doc ${id}`, company_id: "c1", company_name: "Acme", created_at: "2026-12-11T12:00:00Z", file_url: "https://x.example/a.pdf",
  status: "uploaded", folder_id: folder, folder_path: [{ id: folder, name: `Carpeta ${folder}` }],
});
const state = { body: { documents: [doc("d1", "A")], total: 1 }, gate: null as Promise<void> | null };

beforeEach(() => {
  state.body = { documents: [doc("d1", "A")], total: 1 };
  state.gate = null;
  vi.stubGlobal("fetch", vi.fn(async () => {
    if (state.gate) await state.gate;
    return new Response(JSON.stringify({ ...state.body, page: 1, page_size: 200 }), { status: 200 });
  }));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: "/data-room", element: <InvestorDataRoom /> }], { initialEntries: ["/data-room"] });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return client;
}

describe("InvestorDataRoom con una startup: carga incompleta", () => {
  it("mientras cargan los documentos dice de qué startup", async () => {
    let release!: () => void;
    state.gate = new Promise<void>((r) => { release = r; });
    renderPage();
    fireEvent.change(await screen.findByLabelText("Startup"), { target: { value: "c1" } });
    expect(await screen.findByText("Cargando los documentos de Acme…")).toBeInTheDocument();
    await act(async () => { release(); });
  });

  it("si la carga quedó incompleta, la carpeta vacía no afirma que la startup no compartió", async () => {
    const client = renderPage();
    fireEvent.change(await screen.findByLabelText("Startup"), { target: { value: "c1" } });
    fireEvent.click(await screen.findByText("Carpeta A"));
    expect(await screen.findByText("Doc d1")).toBeInTheDocument();
    // Los datos cambian y la carga queda corta: 1 documento cargado de 5, y la carpeta abierta ya no está entre ellos.
    state.body = { documents: [doc("d2", "B")], total: 5 };
    await act(async () => { await client.invalidateQueries({ queryKey: ["portfolio-documents"] }); });
    await waitFor(() => expect(screen.getByText("No encontramos documentos en esta carpeta entre los 1 cargados.")).toBeInTheDocument());
    expect(screen.queryByText(/todavía no ha compartido documentos aquí/)).not.toBeInTheDocument();
  });

  it("con la carga completa, la carpeta vacía conserva el texto de siempre", async () => {
    const client = renderPage();
    fireEvent.change(await screen.findByLabelText("Startup"), { target: { value: "c1" } });
    fireEvent.click(await screen.findByText("Carpeta A"));
    await screen.findByText("Doc d1");
    state.body = { documents: [doc("d2", "B")], total: 1 };
    await act(async () => { await client.invalidateQueries({ queryKey: ["portfolio-documents"] }); });
    await waitFor(() => expect(screen.getByText(/La startup todavía no ha compartido documentos aquí/)).toBeInTheDocument());
  });
});
