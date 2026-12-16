import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import DataRoom from "@/pages/DataRoom";
// El uso de IA y espacio se prueba aparte (AiCreditsIndicator, StorageNotice); acá no hay QueryClient.
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: undefined, role: "user", isOwner: true, refetch: () => {} }) }));


vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: owner.value, loading: false, user: { id: "u1" } }),
}));

const owner = vi.hoisted(() => ({ value: true }));
const fns = vi.hoisted(() => ({ createAndUpload: vi.fn(), createFolder: vi.fn() }));
const state = vi.hoisted(() => ({
  docs: { documents: [] as unknown[], loading: false, isError: false, errorStatus: null as number | null, retry: vi.fn() },
  folders: { folders: [] as unknown[], loading: false, isError: false, errorStatus: null as number | null, retry: vi.fn() },
}));
vi.mock("@/hooks/useDocuments", () => ({
  useDocuments: () => ({
    ...state.docs,
    reload: vi.fn(),
    uploadFile: vi.fn(),
    createAndUpload: fns.createAndUpload,
    deleteDocument: vi.fn(),
    togglePrivacy: vi.fn(),
    setVerified: vi.fn(),
    linkTask: vi.fn(),
  }),
}));
vi.mock("@/hooks/useDocumentFolders", () => ({
  useDocumentFolders: () => ({
    ...state.folders,
    tree: [],
    byId: new Map(),
    nodeById: new Map(),
    reload: vi.fn(),
    pathTo: () => [],
    descendantIds: () => new Set<string>(),
    createFolder: fns.createFolder,
    renameFolder: vi.fn(),
    moveFolder: vi.fn(),
    deleteFolder: vi.fn(),
  }),
}));
vi.mock("@/components/dataRoom/AccessManagementTab", () => ({ AccessManagementTab: () => <p>gestión de accesos</p> }));
vi.mock("@/hooks/useDataRoomTasks", () => ({ useDataRoomTasks: () => ({ tasks: [] }) }));
vi.mock("@/hooks/useAllDocumentShares", () => ({ useAllDocumentShares: () => ({ shares: [] }) }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/data-room"]}>
      <DataRoom />
      <Where />
    </MemoryRouter>
  );

describe("DataRoom: un error de carga no parece un Data Room vacío", () => {
  beforeEach(() => {
    state.docs = { documents: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    state.folders = { folders: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  });

  it("si falla la lista de documentos muestra el aviso con Reintentar y no el vacío", () => {
    state.docs.isError = true;
    state.docs.errorStatus = 500;
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar el Data Room");
    expect(screen.queryByText(/Todavía no has creado ninguna carpeta/)).not.toBeInTheDocument();
    expect(screen.queryByText(/documentos cargados/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(state.docs.retry).toHaveBeenCalledTimes(1);
    expect(state.folders.retry).not.toHaveBeenCalled();
  });

  it("si fallan las carpetas reintenta las carpetas", () => {
    state.folders.isError = true;
    state.folders.errorStatus = 500;
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(state.folders.retry).toHaveBeenCalledTimes(1);
  });

  it("con 401 redirige a /login conservando el destino", async () => {
    state.docs.isError = true;
    state.docs.errorStatus = 401;
    renderPage();
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/login?next=${encodeURIComponent("/data-room")}`));
  });

  it("sin error y sin carpetas sigue mostrando el estado vacío", () => {
    renderPage();
    expect(screen.getByText(/Todavía no has creado ninguna carpeta/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("DataRoom: resumen de documentos (FND-24)", () => {
  const docs = (list: unknown[]) => {
    state.folders = { folders: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    state.docs = { documents: list, loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  };
  const priv = (id: string, extra: object = {}) => ({ id, name: id, folder_id: null, status: "uploaded", is_public: false, ...extra });
  afterEach(() => {
    owner.value = true;
  });

  it("sin documentos no muestra conteo", () => {
    docs([]);
    renderPage();
    expect(screen.queryByText(/\d+ documentos?/)).toBeNull();
  });

  it("con 0 compartidos dice solo 'N documentos', sin '0 compartidos'", () => {
    docs([priv("a"), priv("b", { shared_connection_count: 0 }), priv("c", { status: "missing" })]);
    renderPage();
    expect(screen.getByText(/2 documentos · 1 por subir\./)).toBeInTheDocument();
    expect(screen.queryByText(/compartidos?/)).toBeNull();
    expect(screen.queryByText(/documentos cargados/)).toBeNull();
  });

  it("cuenta lo que la fila rotula como Visible o Compartido (n)", () => {
    docs([priv("a", { is_public: true }), priv("b", { shared_connection_count: 2 }), priv("c"), priv("d", { status: "missing" })]);
    renderPage();
    expect(screen.getByText(/3 documentos · 2 compartidos · 1 por subir\./)).toBeInTheDocument();
  });

  it("un miembro que no es dueño ve el mismo resumen", () => {
    owner.value = false;
    docs([priv("a", { is_public: true }), priv("b")]);
    renderPage();
    expect(screen.getByText(/2 documentos · 1 compartido\./)).toBeInTheDocument();
  });
});

describe("DataRoom: sin Compartir link y la miga", () => {
  beforeEach(() => {
    state.folders = { folders: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  });

  it("no ofrece Compartir link: copia la URL del founder y el fondo no puede usarla (A5)", () => {
    state.docs = { documents: [{ id: "d1", name: "Deck", folder_id: null, uploaded: true }], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    renderPage();
    expect(screen.queryByRole("button", { name: /Compartir link/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/compartir el link/)).not.toBeInTheDocument();
  });

  it("en la raíz no hay miga: 'Data Room' suelto repetía el título y no llevaba a ningún lado", () => {
    state.docs = { documents: [{ id: "d1", name: "Deck", folder_id: null, uploaded: true }], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    renderPage();
    expect(screen.queryByRole("navigation", { name: "Ruta de carpetas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Data Room" })).not.toBeInTheDocument();
  });
});

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <DataRoom />
      <Where />
    </MemoryRouter>
  );

describe("DataRoom: pestaña y carpeta en la URL (M32)", () => {
  beforeEach(() => {
    state.docs = { documents: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    // Con el Data Room vacío no hay pestañas: se parte de una carpeta existente.
    state.folders = { folders: [{ id: "f1" }], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  });

  const tabOf = (name: string) => screen.getByRole("tab", { name });
  const openTab = (name: string) => fireEvent.mouseDown(tabOf(name), { button: 0 });

  it("?tab=accesos abre Accesos y marca la pestaña activa", () => {
    renderAt("/data-room?tab=accesos");
    expect(screen.getByRole("tablist", { name: "Vista del Data Room" })).toBeInTheDocument();
    expect(tabOf("Accesos")).toHaveAttribute("aria-selected", "true");
    expect(tabOf("Explorar")).toHaveAttribute("aria-selected", "false");
  });

  it("cambiar de pestaña escribe ?tab= en la URL", () => {
    renderAt("/data-room");
    openTab("Accesos");
    expect(screen.getByTestId("where").textContent).toBe("/data-room?tab=accesos");
    openTab("Explorar");
    expect(screen.getByTestId("where").textContent).toBe("/data-room");
  });

  it("una pestaña inválida muestra Explorar", () => {
    renderAt("/data-room?tab=zzz");
    expect(tabOf("Explorar")).toHaveAttribute("aria-selected", "true");
  });

  it("una carpeta inexistente vuelve a la raíz y limpia la URL", async () => {
    renderAt("/data-room?carpeta=borrada");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/data-room"));
  });

  it("?carpeta=sin-categorizar se conserva", () => {
    renderAt("/data-room?carpeta=sin-categorizar");
    expect(screen.getByTestId("where").textContent).toBe("/data-room?carpeta=sin-categorizar");
  });
});

describe("DataRoom: guía de documentos (ADR-0092)", () => {
  beforeEach(() => {
    owner.value = true;
    state.docs = { documents: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    state.folders = { folders: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    fns.createAndUpload.mockReset().mockResolvedValue(true);
    fns.createFolder.mockReset().mockResolvedValue("nueva-pitch");
  });

  const uploadPitchDeck = async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Subir Pitch deck" }));
    const file = new File(["%PDF"], "deck.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Archivo"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar documento" }));
    await waitFor(() => expect(fns.createAndUpload).toHaveBeenCalled());
    return file;
  };

  it("sin la carpeta de la categoría la crea en la raíz y sube el documento con su clave", async () => {
    const file = await uploadPitchDeck();
    expect(fns.createFolder).toHaveBeenCalledWith("Pitch", null);
    expect(fns.createAndUpload).toHaveBeenCalledWith("nueva-pitch", "Pitch deck", file, null, true, "pitch_deck");
  });

  it("con la carpeta migrada de la categoría la usa y no crea otra", async () => {
    state.folders.folders = [{ id: "c1_pitch", company_id: "c1", name: "Pitch", parent_folder_id: null, is_locked: true, roadmap_pillar_ids: [], order_index: 0, created_at: "" }];
    await uploadPitchDeck();
    expect(fns.createFolder).not.toHaveBeenCalled();
    expect(fns.createAndUpload.mock.calls[0][0]).toBe("c1_pitch");
  });

  it("un miembro sube desde la guía en privado", async () => {
    owner.value = false;
    await uploadPitchDeck();
    expect(fns.createAndUpload.mock.calls[0][4]).toBe(false);
  });
});
