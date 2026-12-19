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

// API simulada de list-shared-documents: respeta page, page_size, q y sort. Cada página trae un grupo con su número, para ver cuál se muestra.
type Handler = (url: URL) => Response | Promise<Response>;
let TOTAL = 120;
let handler: Handler | null;
const fetched: URL[] = [];
const pageOf = (n: number) =>
  new Response(
    JSON.stringify({
      documents: [{ id: `d${n}`, name: `Doc página ${n}`, company_id: `c${n}`, company_name: `Alfa ${n}`, created_at: "2026-12-11T12:00:00Z", file_url: "https://x.example/a.pdf" }],
      total: TOTAL,
      page: n,
      page_size: 50,
    }),
    { status: 200 },
  );
function api(input: unknown): Promise<Response> | Response {
  const url = new URL(String(input));
  fetched.push(url);
  if (handler) return handler(url);
  if (url.searchParams.get("page_size") === "5") return pageOf(1);
  return pageOf(Number(url.searchParams.get("page")));
}
const mainFetches = () => fetched.filter((u) => u.searchParams.get("page_size") === "50");

function renderAt(path: string) {
  const router = createMemoryRouter([{ path: "/data-room", element: <InvestorDataRoom /> }], { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  const utils = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, ...utils };
}
const search = (router: ReturnType<typeof renderAt>["router"]) => router.state.location.search;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));

beforeEach(() => {
  TOTAL = 120;
  handler = null;
  fetched.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => api(input)));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Data Room del fondo: paginación (contrato de integración)", () => {
  it("la primera carga pide page=1 y page_size=50, y muestra rango, indicador y botones bajo la lista", async () => {
    renderAt("/data-room");
    expect(await screen.findByText("Alfa 1 · Sin categorizar")).toBeInTheDocument();
    expect(mainFetches()[0].searchParams.get("page")).toBe("1");
    expect(mainFetches()[0].searchParams.get("page_size")).toBe("50");
    const nav = screen.getByRole("navigation", { name: "Paginación de documentos" });
    expect(nav).toHaveTextContent("Mostrando 1 a 50 de 120");
    expect(nav).toHaveTextContent("Página 1 de 3");
    // La paginación va después de la lista en el documento.
    const list = screen.getByText("Alfa 1 · Sin categorizar");
    expect(list.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("?page=2 abre en la página 2 (pide page=2 desde el primer pedido)", async () => {
    renderAt("/data-room?page=2");
    expect(await screen.findByText("Alfa 2 · Sin categorizar")).toBeInTheDocument();
    expect(mainFetches().every((u) => u.searchParams.get("page") === "2")).toBe(true);
    expect(screen.getByRole("navigation", { name: "Paginación de documentos" })).toHaveTextContent("Mostrando 51 a 100 de 120");
  });

  it("una página fuera de rango se acota a la última y se reemplaza la URL (sin entrada nueva)", async () => {
    const { router } = renderAt("/data-room?page=9");
    expect(await screen.findByText("Alfa 3 · Sin categorizar")).toBeInTheDocument();
    await waitFor(() => expect(search(router)).toBe("?page=3"));
    expect(router.state.historyAction).toBe("REPLACE");
    expect(router.state.historyAction).not.toBe("PUSH");
    // Mientras tanto no se mostró un vacío engañoso.
    expect(screen.queryByText("Todavía no hay documentos compartidos.")).not.toBeInTheDocument();
  });

  it.each(["abc", "0", "-4", "2.5x"])("?page=%s (basura) se trata como la página 1 y se limpia la URL con replace", async (raw) => {
    const { router } = renderAt(`/data-room?page=${raw}`);
    expect(await screen.findByText("Alfa 1 · Sin categorizar")).toBeInTheDocument();
    await waitFor(() => expect(search(router)).toBe(""));
    expect(router.state.historyAction).toBe("REPLACE");
    expect(mainFetches().every((u) => u.searchParams.get("page") === "1")).toBe(true);
  });

  it("Siguiente y Anterior hacen push: Atrás vuelve a la página anterior", async () => {
    const { router } = renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    click("Siguiente");
    await screen.findByText("Alfa 2 · Sin categorizar");
    expect(search(router)).toBe("?page=2");
    expect(router.state.historyAction).toBe("PUSH");
    click("Anterior");
    await screen.findByText("Alfa 1 · Sin categorizar");
    // Volver a la 1 quita el parámetro, y la entrada también es un push.
    expect(search(router)).toBe("");
    await act(async () => { await router.navigate(-1); });
    expect(search(router)).toBe("?page=2");
    await screen.findByText("Alfa 2 · Sin categorizar");
  });

  it("mientras carga la página siguiente la lista anterior no se vacía y los botones no responden", async () => {
    let release: () => void = () => {};
    handler = (url) => {
      const n = Number(url.searchParams.get("page"));
      if (url.searchParams.get("page_size") === "5") return pageOf(1);
      if (n === 2) return new Promise<Response>((resolve) => { release = () => resolve(pageOf(2)); });
      return pageOf(n);
    };
    renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    click("Siguiente");
    // La 2 está en vuelo: sigue la lista de la 1, el indicador no salta y el bloque queda ocupado.
    await waitFor(() => expect(mainFetches().some((u) => u.searchParams.get("page") === "2")).toBe(true));
    expect(screen.getByText("Alfa 1 · Sin categorizar")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Paginación de documentos" });
    expect(nav).toHaveAttribute("aria-busy", "true");
    expect(nav).toHaveTextContent("Página 1 de 3");
    expect(screen.getByRole("button", { name: /^Siguiente/ })).toHaveAttribute("aria-disabled", "true");
    await act(async () => { release(); });
    await screen.findByText("Alfa 2 · Sin categorizar");
    expect(screen.queryByText("Alfa 1 · Sin categorizar")).not.toBeInTheDocument();
    expect(nav).not.toHaveAttribute("aria-busy");
    expect(nav).toHaveTextContent("Página 2 de 3");
  });

  it("al cambiar de página el desplazamiento va al inicio de la lista y el foco se queda en el botón", async () => {
    renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    const next = screen.getByRole("button", { name: /^Siguiente/ });
    next.focus();
    click("Siguiente");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    await screen.findByText("Alfa 2 · Sin categorizar");
    expect(screen.getByRole("button", { name: /^Siguiente/ })).toHaveFocus();
  });

  it("si falla la página pedida: error en la paginación y Reintentar vuelve a pedir la MISMA página", async () => {
    let failPage2 = true;
    handler = (url) => {
      const n = Number(url.searchParams.get("page"));
      if (url.searchParams.get("page_size") === "5") return pageOf(1);
      if (n === 2 && failPage2) return new Response("{}", { status: 500 });
      return pageOf(n);
    };
    const { router } = renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    screen.getByRole("button", { name: /^Siguiente/ }).focus();
    click("Siguiente");
    expect(await screen.findByText("No pudimos cargar esta página. Prueba de nuevo.")).toBeInTheDocument();
    expect(search(router)).toBe("?page=2");
    // La paginación no se desmonta al fallar: el foco sigue en el botón.
    expect(screen.getByRole("button", { name: /^Siguiente/ })).toHaveFocus();
    // No se muestra la lista de otra página como si fuera la 2.
    expect(screen.queryByText("Alfa 1 · Sin categorizar")).not.toBeInTheDocument();
    failPage2 = false;
    const before = mainFetches().length;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Alfa 2 · Sin categorizar");
    const retried = mainFetches().slice(before);
    expect(retried).toHaveLength(1);
    expect(retried[0].searchParams.get("page")).toBe("2");
    expect(screen.queryByText("No pudimos cargar esta página. Prueba de nuevo.")).not.toBeInTheDocument();
  });

  it("reintentar tras un fallo de página: el botón no se desmonta, nunca se ve la página 1 ni el foco cae en body; al éxito el foco va al inicio de la lista", async () => {
    let mode: "fail" | "hold" | "ok" = "fail";
    let release: (r: Response) => void = () => {};
    handler = (url) => {
      const n = Number(url.searchParams.get("page"));
      if (url.searchParams.get("page_size") === "5") return pageOf(1);
      if (n === 2 && mode === "fail") return new Response("{}", { status: 500 });
      if (n === 2 && mode === "hold") return new Promise<Response>((resolve) => { release = resolve; });
      return pageOf(n);
    };
    const { router } = renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    click("Siguiente");
    const retryBtn = await screen.findByRole("button", { name: "Reintentar" });
    retryBtn.focus();

    // Reintento 1: queda en vuelo y luego vuelve a fallar.
    mode = "hold";
    const before = mainFetches().length;
    fireEvent.click(retryBtn);
    await waitFor(() => expect(mainFetches().length).toBeGreaterThan(before));
    // Durante el pedido: el mismo botón montado, ocupado, con el foco; ni la página 1 ni la lista ni un cargando.
    expect(screen.getByRole("button", { name: "Reintentar" })).toBe(retryBtn);
    expect(retryBtn).toHaveAttribute("aria-busy", "true");
    expect(retryBtn).toHaveAttribute("aria-disabled", "true");
    expect(retryBtn).toHaveFocus();
    expect(screen.queryByText("Alfa 1 · Sin categorizar")).not.toBeInTheDocument();
    expect(screen.queryByText(/Alfa \d · Sin categorizar/)).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Paginación de documentos" })).toHaveTextContent("Página 2 de 3");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(search(router)).toBe("?page=2");
    // Un clic más mientras reintenta no lanza otro pedido.
    const inFlight = mainFetches().length;
    fireEvent.click(retryBtn);
    expect(mainFetches().length).toBe(inFlight);
    // Los reintentos automáticos del cliente también devuelven 500.
    mode = "fail";
    await act(async () => { release(new Response("{}", { status: 500 })); });
    await waitFor(() => expect(retryBtn).not.toHaveAttribute("aria-busy"));
    expect(screen.getByRole("button", { name: "Reintentar" })).toBe(retryBtn);
    expect(retryBtn).toHaveFocus();
    expect(document.body).not.toHaveFocus();
    expect(screen.queryByText(/Alfa \d · Sin categorizar/)).not.toBeInTheDocument();
    expect(screen.getByText("No pudimos cargar esta página. Prueba de nuevo.")).toBeInTheDocument();

    // Reintento 2: sale bien. El foco va al inicio de la lista, nunca a body.
    mode = "ok";
    fireEvent.click(retryBtn);
    await screen.findByText("Alfa 2 · Sin categorizar");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    const top = screen.getByRole("group", { name: "Documentos, página 2 de 3" });
    await waitFor(() => expect(top).toHaveFocus());
    expect(document.body).not.toHaveFocus();
    expect(search(router)).toBe("?page=2");
  });

  it("si la página que falló se vuelve a pedir, nunca se pide la 1 ni se muestra su lista mientras tanto", async () => {
    let fail = true;
    let release: () => void = () => {};
    handler = (url) => {
      const n = Number(url.searchParams.get("page"));
      if (url.searchParams.get("page_size") === "5") return pageOf(1);
      if (n === 2 && fail) return new Response("{}", { status: 500 });
      if (n === 2) return new Promise<Response>((resolve) => { release = () => resolve(pageOf(2)); });
      return pageOf(n);
    };
    renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    click("Siguiente");
    await screen.findByRole("button", { name: "Reintentar" });
    fail = false;
    fetched.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(mainFetches()).toHaveLength(1));
    expect(mainFetches()[0].searchParams.get("page")).toBe("2");
    expect(screen.queryByText("Alfa 1 · Sin categorizar")).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Paginación de documentos" })).not.toHaveTextContent("Página 1 de");
    await act(async () => { release(); });
    await screen.findByText("Alfa 2 · Sin categorizar");
    expect(mainFetches().every((u) => u.searchParams.get("page") === "2")).toBe(true);
  });

  it("si falla la primera carga no hay paginación: el error de siempre con Reintentar", async () => {
    handler = () => new Response("{}", { status: 500 });
    renderAt("/data-room?page=2");
    expect(await screen.findByRole("button", { name: /Reintentar/ })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Paginación de documentos" })).not.toBeInTheDocument();
  });

  it("el contador usa el total del servidor y ya no habla de los primeros 50", async () => {
    renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    expect(screen.getByRole("status")).toHaveTextContent(/^120 documentos$/);
    expect(document.body.textContent).not.toMatch(/primeros|afina la búsqueda/);
  });

  it("Subidos recientemente: visible en la página 1 y oculto desde la página 2, sin pedirse", async () => {
    renderAt("/data-room");
    expect(await screen.findByText("Subidos recientemente")).toBeInTheDocument();
    click("Siguiente");
    await screen.findByText("Alfa 2 · Sin categorizar");
    expect(screen.queryByText("Subidos recientemente")).not.toBeInTheDocument();
    const recents = fetched.filter((u) => u.searchParams.get("page_size") === "5");
    expect(recents.every((u) => u.searchParams.get("sort") === "created_at_desc" && u.searchParams.get("page") === "1")).toBe(true);
  });

  it("con una sola página solo el rango, sin botones; con total 0 no hay paginación", async () => {
    TOTAL = 12;
    const first = renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    expect(screen.getByText("Mostrando 1 a 12 de 12")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Siguiente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Paginación de documentos" })).not.toBeInTheDocument();
    first.unmount();

    handler = () => new Response(JSON.stringify({ documents: [], total: 0, page: 1, page_size: 50 }), { status: 200 });
    renderAt("/data-room");
    expect(await screen.findByText("Todavía no hay documentos compartidos.")).toBeInTheDocument();
    expect(screen.queryByText(/Mostrando/)).not.toBeInTheDocument();
  });

  it("cambiar el orden vuelve a la página 1 y borra ?page= en el mismo cambio, sin pedido intermedio con la página vieja", async () => {
    const { router } = renderAt("/data-room?page=2");
    await screen.findByText("Alfa 2 · Sin categorizar");
    fetched.length = 0;
    fireEvent.change(screen.getByLabelText("Ordenar por"), { target: { value: "name_desc" } });
    await screen.findByText("Alfa 1 · Sin categorizar");
    expect(search(router)).toBe("");
    const withSort = mainFetches().filter((u) => u.searchParams.get("sort") === "name_desc");
    expect(withSort.map((u) => u.searchParams.get("page"))).toEqual(["1"]);
    expect(mainFetches().some((u) => u.searchParams.get("page") === "2")).toBe(false);
  });

  it("cambiar la búsqueda vuelve a la página 1 y borra ?page= en el mismo cambio, sin pedido intermedio", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { router } = renderAt("/data-room?page=3");
    await screen.findByText("Alfa 3 · Sin categorizar");
    fetched.length = 0;
    fireEvent.change(screen.getByLabelText("Buscar documento"), { target: { value: "bal" } });
    fireEvent.change(screen.getByLabelText("Buscar documento"), { target: { value: "balance" } });
    // Antes de la pausa no cambia nada: ni pedido ni URL.
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(search(router)).toBe("?page=3");
    expect(fetched).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(100); });
    await screen.findByText("Alfa 1 · Sin categorizar");
    expect(search(router)).toBe("");
    const withQ = mainFetches().filter((u) => u.searchParams.get("q") === "balance");
    expect(withQ.map((u) => u.searchParams.get("page"))).toEqual(["1"]);
    expect(mainFetches().filter((u) => u.searchParams.get("page") === "3")).toHaveLength(0);
  });

  it("Quitar búsqueda vuelve a la página 1, devuelve el foco al buscador y quita ?page=", async () => {
    handler = (url) => {
      if (url.searchParams.get("q")) return new Response(JSON.stringify({ documents: [], total: 0, page: 1, page_size: 50 }), { status: 200 });
      return pageOf(Number(url.searchParams.get("page")));
    };
    const { router } = renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    const input = screen.getByLabelText("Buscar documento");
    fireEvent.change(input, { target: { value: "zzzz" } });
    await screen.findByText("Ningún documento coincide con tu búsqueda.", undefined, { timeout: 2000 });
    fireEvent.click(screen.getByRole("button", { name: "Quitar búsqueda" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    await screen.findByText("Alfa 1 · Sin categorizar");
    expect(search(router)).toBe("");
  });

  it("con una startup elegida no se pagina: sin paginación, page=1 y sin ?page=", async () => {
    const { router } = renderAt("/data-room?page=2");
    await screen.findByText("Alfa 2 · Sin categorizar");
    fetched.length = 0;
    fireEvent.change(screen.getByLabelText("Startup"), { target: { value: "c1" } });
    await waitFor(() => expect(mainFetches().some((u) => u.searchParams.get("company_ids") === "c1")).toBe(true));
    expect(search(router)).toBe("");
    expect(mainFetches().filter((u) => u.searchParams.get("company_ids") === "c1").every((u) => u.searchParams.get("page") === "1")).toBe(true);
    expect(screen.queryByRole("navigation", { name: "Paginación de documentos" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Mostrando/)).not.toBeInTheDocument();
  });

  it("con una startup elegida y más documentos que los mostrados avisa cuántos se ven de cuántos", async () => {
    handler = (url) => {
      if (url.searchParams.get("company_ids")) {
        const docs = Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, name: `Contrato ${i}`, company_id: "c1", company_name: "Acme", created_at: "2026-12-11T12:00:00Z", file_url: "https://x.example/a.pdf" }));
        return new Response(JSON.stringify({ documents: docs, total: 1070, page: 1, page_size: 50 }), { status: 200 });
      }
      if (url.searchParams.get("page_size") === "5") return pageOf(1);
      return pageOf(Number(url.searchParams.get("page")));
    };
    renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    fireEvent.change(screen.getByLabelText("Startup"), { target: { value: "c1" } });
    expect(await screen.findByText("Se muestran 50 de 1.070 documentos. Para ver el resto, elige Todas las startups y busca Acme.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Paginación de documentos" })).not.toBeInTheDocument();
  });

  it("con una startup elegida y todos los documentos a la vista no hay aviso", async () => {
    handler = (url) => {
      if (url.searchParams.get("company_ids")) return new Response(JSON.stringify({ documents: [{ id: "s1", name: "Contrato", company_id: "c1", company_name: "Acme", created_at: "2026-12-11T12:00:00Z", file_url: "https://x.example/a.pdf" }], total: 1, page: 1, page_size: 50 }), { status: 200 });
      return pageOf(Number(url.searchParams.get("page")) || 1);
    };
    renderAt("/data-room");
    await screen.findByText("Alfa 1 · Sin categorizar");
    fireEvent.change(screen.getByLabelText("Startup"), { target: { value: "c1" } });
    await screen.findByText("Acme", { exact: false });
    await waitFor(() => expect(screen.queryByText(/Se muestran/)).not.toBeInTheDocument());
  });
});
