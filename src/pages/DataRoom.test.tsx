import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetLoginRedirectState } from "@/lib/navigation";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DataRoom from "@/pages/DataRoom";
// El uso de IA y espacio se prueba aparte (AiCreditsIndicator, StorageNotice); acá no hay QueryClient.
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: undefined, role: "user", isOwner: true, refetch: () => {} }) }));


vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: owner.value, loading: false, user: { id: "u1" } }),
}));

const owner = vi.hoisted(() => ({ value: true }));
const ro = vi.hoisted(() => ({ value: false }));
vi.mock("@/hooks/useReadOnly", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useReadOnly")>();
  return {
    ...actual,
    useReadOnly: () =>
      ro.value
        ? { readOnly: true, reason: "plan", explanation: "Tu startup está en solo lectura. Explicación de prueba.", writeProps: { disabled: true, "aria-disabled": true } }
        : actual.useReadOnly(),
  };
});
const fns = vi.hoisted(() => ({ createAndUpload: vi.fn(), createFolder: vi.fn() }));
const state = vi.hoisted(() => ({
  docs: { documents: [] as unknown[], loading: false, isError: false, errorStatus: null as number | null, retry: vi.fn() },
  folders: { folders: [] as unknown[], loading: false, isError: false, errorStatus: null as number | null, retry: vi.fn() },
  shares: [] as unknown[],
  sharesLoading: false,
  sharesFailed: false,
  path: [] as { id: string; name: string }[],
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
    byId: new Map((state.folders.folders as { id: string }[]).map((f) => [f.id, f])),
    nodeById: new Map(),
    reload: vi.fn(),
    pathTo: () => state.path,
    descendantIds: () => new Set<string>(),
    createFolder: fns.createFolder,
    renameFolder: vi.fn(),
    moveFolder: vi.fn(),
    deleteFolder: vi.fn(),
  }),
}));
vi.mock("@/components/dataRoom/AccessManagementTab", () => ({ AccessManagementTab: () => <p>gestión de accesos</p> }));
const tasksState = vi.hoisted(() => ({ errorStatus: null as number | null }));
vi.mock("@/hooks/useDataRoomTasks", () => ({ useDataRoomTasks: () => ({ tasks: [], isError: tasksState.errorStatus !== null, errorStatus: tasksState.errorStatus, retry: vi.fn() }) }));
vi.mock("@/hooks/useAllDocumentShares", () => ({ useAllDocumentShares: () => ({ shares: state.shares, loading: state.sharesLoading, isError: state.sharesFailed }) }));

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
    expect(screen.queryByText("Documentos que te va a pedir un fondo")).not.toBeInTheDocument();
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

  describe("401 (sesión vencida)", () => {
    const realLocation = window.location;
    const assign = vi.fn();
    beforeEach(() => {
      assign.mockClear();
      resetLoginRedirectState();
      sessionStorage.clear();
      tasksState.errorStatus = null;
      Object.defineProperty(window, "location", { configurable: true, value: { pathname: "/data-room", search: "", assign } });
    });
    afterEach(() => {
      Object.defineProperty(window, "location", { configurable: true, value: realLocation });
      tasksState.errorStatus = null;
    });

    it("con 401 va a /login conservando el destino, con recarga completa", async () => {
      state.docs.isError = true;
      state.docs.errorStatus = 401;
      renderPage();
      await waitFor(() => expect(assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/data-room")}`));
      expect(screen.getByTestId("where").textContent).toBe("/data-room");
    });

    it("401 simultáneo de documentos y tareas: una sola redirección, con next", async () => {
      state.docs.isError = true;
      state.docs.errorStatus = 401;
      tasksState.errorStatus = 401;
      renderPage();
      await waitFor(() => expect(assign).toHaveBeenCalled());
      expect(assign).toHaveBeenCalledTimes(1);
      expect(assign).toHaveBeenCalledWith("/login?next=%2Fdata-room");
      expect(screen.getByTestId("where").textContent).toBe("/data-room");
    });
  });

  it("sin error y sin carpetas el punto de partida es la guía, con crear carpeta como alternativa", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Documentos que te va a pedir un fondo" })).toBeInTheDocument();
    expect(screen.getByText("También puedes ordenar tus documentos en carpetas propias.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear carpeta" })).toBeInTheDocument();
    // N2: la alternativa va antes de la guía, no después de los 26 botones Subir.
    const create = screen.getByRole("button", { name: "Crear carpeta" });
    const firstUpload = screen.getAllByRole("button", { name: /^Subir / })[0];
    expect(create.compareDocumentPosition(firstUpload) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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

  it("cuenta como compartido el documento de una carpeta compartida", () => {
    docs([priv("a", { shared_via_folder: true }), priv("b", { shared_via_folder: false }), priv("c")]);
    renderPage();
    expect(screen.getByText(/3 documentos · 1 compartido\./)).toBeInTheDocument();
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

  it("?tab=access abre Accesos y marca la pestaña activa", () => {
    renderAt("/data-room?tab=access");
    expect(screen.getByRole("tablist", { name: "Vista del Data Room" })).toBeInTheDocument();
    expect(tabOf("Accesos")).toHaveAttribute("aria-selected", "true");
    expect(tabOf("Explorar")).toHaveAttribute("aria-selected", "false");
  });

  it("cambiar de pestaña escribe ?tab= en la URL", () => {
    renderAt("/data-room");
    openTab("Accesos");
    expect(screen.getByTestId("where").textContent).toBe("/data-room?tab=access");
    openTab("Explorar");
    expect(screen.getByTestId("where").textContent).toBe("/data-room");
  });

  it("AUD-190: un miembro con ?tab=access ve Explorar, sin pestañas ni gestión de accesos", () => {
    owner.value = false;
    try {
      renderAt("/data-room?tab=access");
      expect(screen.queryByRole("tablist", { name: "Vista del Data Room" })).not.toBeInTheDocument();
      expect(screen.queryByText("gestión de accesos")).not.toBeInTheDocument();
    } finally {
      owner.value = true;
    }
  });

  it("AUD-175: en Sin categorizar vacío no se ofrece Agregar documento", () => {
    state.docs.documents = [{ id: "d1", name: "Doc", folder_id: "f1", status: "uploaded" }];
    renderAt("/data-room?folder=uncategorized");
    expect(screen.getByText("Esta carpeta está vacía.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agregar documento" })).not.toBeInTheDocument();
  });

  it("una pestaña inválida muestra Explorar", () => {
    renderAt("/data-room?tab=zzz");
    expect(tabOf("Explorar")).toHaveAttribute("aria-selected", "true");
  });

  it("una carpeta inexistente vuelve a la raíz y limpia la URL", async () => {
    renderAt("/data-room?folder=borrada");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/data-room"));
  });

  it("?folder=uncategorized se conserva", () => {
    renderAt("/data-room?folder=uncategorized");
    expect(screen.getByTestId("where").textContent).toBe("/data-room?folder=uncategorized");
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
    fireEvent.click(screen.getByRole("button", { name: "Subir documento" }));
    await waitFor(() => expect(fns.createAndUpload).toHaveBeenCalled());
    return file;
  };

  it("sin la carpeta de la categoría la crea en la raíz y sube el documento con su clave, privado por defecto (M2)", async () => {
    const file = await uploadPitchDeck();
    expect(fns.createFolder).toHaveBeenCalledWith("Pitch", null);
    expect(fns.createAndUpload).toHaveBeenCalledWith("nueva-pitch", "Pitch deck", file, null, false, "pitch_deck");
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

  // B2 de la revisión de diseño: con contenido propio, la guía va debajo de las carpetas y no las empuja fuera de la pantalla.
  it("con contenido propio la guía queda después de la lista", () => {
    state.docs.documents = [{ id: "d9", name: "Contrato propio", folder_id: null, status: "uploaded", is_public: false }];
    renderPage();
    const folder = screen.getByText("Sin categorizar");
    const guide = screen.getByRole("heading", { name: "Documentos que te va a pedir un fondo" });
    expect(folder.compareDocumentPosition(guide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("También puedes ordenar tus documentos en carpetas propias.")).not.toBeInTheDocument();
  });

  // N5: en solo lectura, el vacío usa la explicación común (quién puede hacer qué) y no ofrece crear ni subir.
  it("en solo lectura el vacío explica qué hacer, sin Crear carpeta ni Subir", () => {
    ro.value = true;
    try {
      renderPage();
      expect(screen.getByText("Tu startup está en solo lectura. Explicación de prueba.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Crear carpeta" })).not.toBeInTheDocument();
      expect(screen.queryAllByRole("button", { name: /^Subir / })).toHaveLength(0);
    } finally {
      ro.value = false;
    }
  });

  // N1 de la segunda revisión de diseño: un comentario // dentro de un fragmento JSX se renderiza como texto.
  it("con contenido propio no muestra comentarios del código", () => {
    state.docs.documents = [{ id: "d9", name: "Contrato propio", folder_id: null, status: "uploaded", is_public: false }];
    const { container } = renderPage();
    expect(container.textContent).not.toMatch(/Sin overflow-hidden|regla CLAUDE\.md/);
  });

  // El aviso de visibilidad se calcula sobre la carpeta de la categoría, no sobre la que está abierta (FND-24 con ADR-0092).
  it("sin la carpeta de la categoría avisa que nadie lo verá hasta compartirlo", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Subir Pitch deck" }));
    expect(screen.getByLabelText("Privacidad")).toHaveValue("private");
    expect(screen.getByText("Ningún fondo lo verá hasta que lo compartas.")).toBeInTheDocument();
    expect(screen.queryByText(/No pudimos comprobar/)).not.toBeInTheDocument();
  });

  it("con la carpeta de la categoría compartida nombra al fondo que lo va a ver", () => {
    state.folders.folders = [{ id: "c1_pitch", company_id: "c1", name: "Pitch", parent_folder_id: null, is_locked: true, roadmap_pillar_ids: [], order_index: 0, created_at: "" }];
    state.path = [{ id: "c1_pitch", name: "Pitch" }];
    state.shares = [{ resource_type: "folder", folder_id: "c1_pitch", counterpart_name: "Fondo Uno", is_expired: false }];
    try {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Subir Pitch deck" }));
      expect(screen.getByText("Esta carpeta está compartida con Fondo Uno: lo verá apenas lo subas.")).toBeInTheDocument();
    } finally {
      state.path = [];
      state.shares = [];
    }
  });
});

describe("DataRoom: subir a una carpeta compartida (FND-24)", () => {
  const folder = (id: string, parent: string | null) => ({ id, name: id, company_id: "c1", parent_folder_id: parent, is_locked: false, roadmap_pillar_ids: [], order_index: 0, created_at: "2026-11-01T00:00:00Z" });
  const dd = (extra: object) => ({ id: "d1", name: "Doc", folder_id: "f1", status: "uploaded", is_public: false, ...extra });
  afterEach(() => {
    state.shares = [];
    state.sharesLoading = false;
    state.sharesFailed = false;
    state.path = [];
    owner.value = true;
  });
  const open = (docs: unknown[] = []) => {
    state.docs = { documents: docs, loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    state.folders = { folders: [folder("f0", null), folder("f1", "f0")], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    state.path = [{ id: "f0", name: "f0" }, { id: "f1", name: "f1" }];
    // Las filas con documentos montan ShareDialog, que usa react-query.
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/data-room?folder=f1"]}>
          <DataRoom />
        </MemoryRouter>
      </QueryClientProvider>
    );
    fireEvent.click(screen.getAllByRole("button", { name: /Agregar documento/ })[0]);
  };
  const choosePrivate = () => fireEvent.change(screen.getByLabelText("Privacidad"), { target: { value: "private" } });
  const folderShare = (folder_id: string, name = "Fondo Uno") => ({ resource_type: "folder", folder_id, counterpart_name: name, is_expired: false });

  it("dueño, carpeta ancestra compartida: dice con quién y no ofrece 'solo tú'", () => {
    state.shares = [folderShare("f0")];
    open();
    choosePrivate();
    expect(screen.getByText("Esta carpeta está compartida con Fondo Uno: lo verá apenas lo subas.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Solo los fondos con acceso a la carpeta" })).toBeInTheDocument();
  });

  it("dueño, shares cargados y carpeta sin compartir: Privado, solo tu startup", () => {
    open();
    choosePrivate();
    expect(screen.getByRole("option", { name: "Privado, solo tu startup" })).toBeInTheDocument();
    expect(screen.getByText("Ningún fondo lo verá hasta que lo compartas.")).toBeInTheDocument();
  });

  it("dueño: la lista de shares dice que no, pero un documento de la carpeta trae shared_via_folder true: compartida (la señal de compartido gana)", () => {
    state.shares = [];
    open([dd({ shared_via_folder: true })]);
    choosePrivate();
    expect(screen.getByRole("option", { name: "Solo los fondos con acceso a la carpeta" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Privado, solo tu startup" })).not.toBeInTheDocument();
  });

  it("dueño con la consulta de shares cargando: no afirma privacidad", () => {
    state.sharesLoading = true;
    state.shares = [];
    open();
    choosePrivate();
    expect(screen.queryByRole("option", { name: "Privado, solo tu startup" })).not.toBeInTheDocument();
    expect(screen.getByText(/No pudimos comprobar si esta carpeta está compartida\./)).toBeInTheDocument();
  });

  it("dueño con la consulta de shares fallada: no afirma privacidad", () => {
    state.sharesFailed = true;
    open();
    choosePrivate();
    expect(screen.queryByRole("option", { name: "Privado, solo tu startup" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Privado, salvo que la carpeta esté compartida" })).toBeInTheDocument();
  });

  it("dueño con la consulta fallada pero un documento de la carpeta con shared_via_folder true: compartida", () => {
    state.sharesFailed = true;
    open([dd({ shared_via_folder: true })]);
    choosePrivate();
    expect(screen.getByText("Esta carpeta está compartida con al menos un fondo: lo verá apenas lo subas.")).toBeInTheDocument();
  });

  it.each([
    ["true", [dd({ shared_via_folder: true })], /Esta carpeta está compartida con al menos un fondo: lo verá apenas lo subas\./],
    ["false", [dd({ shared_via_folder: false })], /Ahora esta carpeta no está compartida\./],
    ["ausente", [dd({})], /El fondo lo verá solo si quien administra tu startup comparte este documento o esta carpeta\./],
    ["solo un documento por subir", [dd({ status: "missing", shared_via_folder: false })], /El fondo lo verá solo si quien administra/],
    ["carpeta vacía", [], /El fondo lo verá solo si quien administra/],
  ])("miembro, documentos con shared_via_folder %s", (_n, docs, text) => {
    owner.value = false;
    open(docs as unknown[]);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByLabelText("Privacidad")).not.toBeInTheDocument();
  });
});
