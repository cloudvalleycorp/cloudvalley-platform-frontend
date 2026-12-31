import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PlatformAgentPanel } from "@/components/ai/PlatformAgentPanel";
// El uso de IA y espacio se prueba aparte (AiCreditsIndicator, StorageNotice); acá no hay QueryClient.
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: undefined, role: "user", isOwner: true, refetch: () => {}, invalidate: () => {} }) }));


const UI = { selectedMetricId: null, selectedCategoryId: null, selectedReportId: null, currentPeriodId: null };

const json = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const answer = (text: string, trace: unknown[] = []) => ({
  conversation_id: "conv1",
  intent_recognized: "",
  tool_plan: [],
  data_used: [],
  answer: text,
  pending_clarifications: [],
  action_requests: [],
  observability_trace: trace,
  registry: { agent: "", domain: "", tool_count: 0, tools: [] },
});

const REPORT_PROPOSAL_TRACE = [
  {
    tool: "create-report-from-proposal",
    result: {
      status: "pending_confirmation",
      proposed: { name: "Board de octubre", period: "2026-10", sections: [{ title: "Growth", metric_ids: ["mrr"] }] },
      proposal_id: "prop-123",
      proposal_expires_at: "2026-11-06T18:00:00Z",
    },
  },
];

type FetchMock = ReturnType<typeof vi.fn>;

function agentCalls(fn: FetchMock) {
  return fn.mock.calls
    .filter(([url]) => String(url).endsWith("/platform-agent"))
    .map(([, init]) => JSON.parse((init as RequestInit).body as string) as Record<string, unknown>);
}

function renderPanel(onAgentWrote = vi.fn()) {
  render(
    <MemoryRouter>
      <PlatformAgentPanel
        open
        onOpenChange={() => {}}
        companyId="c1"
        surface="founder_dashboard"
        uiContext={UI}
        onAgentWrote={onAgentWrote}
      />
    </MemoryRouter>
  );
  return { onAgentWrote };
}

const box = () => screen.getByLabelText("Escribe tu pedido…") as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
const enter = (init: KeyboardEventInit = {}) => fireEvent.keyDown(box(), { key: "Enter", ...init });
const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Asistente: no se pierde lo que escribiste", () => {
  it("si la pregunta falla, el texto vuelve al campo con el motivo y Reintentar reenvía lo mismo", async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () =>
      ++calls === 1 ? json(503, { error: "La IA no está disponible ahora." }) : json(200, answer("Tu MRR creció."))
    );
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    type("¿cómo viene el MRR?");
    enter();
    expect(await screen.findByRole("alert")).toHaveTextContent("La IA no está disponible ahora.");
    expect(box().value).toBe("¿cómo viene el MRR?");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Tu MRR creció.")).toBeInTheDocument();
    expect(agentCalls(fetchMock).map((b) => b.question)).toEqual(["¿cómo viene el MRR?", "¿cómo viene el MRR?"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(box().value).toBe("");
  });

  it("con 429 dice cuándo reintentar si el servidor lo informa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(429, { error: "limite" }, { "Retry-After": "300" })));
    renderPanel();
    type("hola");
    enter();
    expect(await screen.findByRole("alert")).toHaveTextContent("5 minutos");
    expect(box().value).toBe("hola");
  });

  it("un error de red también conserva el texto", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))));
    renderPanel();
    type("hola");
    enter();
    expect(await screen.findByRole("alert")).toHaveTextContent("conexión");
    expect(box().value).toBe("hola");
  });
});

describe("Asistente: sin doble envío", () => {
  it("Enter no envía mientras hay una consulta en curso", async () => {
    let release: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (release = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    type("primera");
    enter();
    type("segunda");
    enter();
    enter();
    expect(agentCalls(fetchMock)).toHaveLength(1);
    release(json(200, answer("listo")));
    expect(await screen.findByText("listo")).toBeInTheDocument();
    expect(agentCalls(fetchMock)).toHaveLength(1);
  });

  it("Enter dentro de una composición (IME) no envía", () => {
    const fetchMock = vi.fn(async () => json(200, answer("x")));
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    type("かな");
    enter({ isComposing: true });
    enter({ keyCode: 229 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Asistente: confirma con la propuesta del servidor", () => {
  async function openProposal(fetchMock: FetchMock) {
    vi.stubGlobal("fetch", fetchMock);
    const handlers = renderPanel();
    type("haz el reporte del mes");
    enter();
    expect(await screen.findByText("Board de octubre")).toBeInTheDocument();
    return handlers;
  }

  const proposalThen = (confirmResponse: () => Response) =>
    vi.fn(async (_url: string, init?: RequestInit) =>
      bodyOf(init).proposal_id || bodyOf(init).confirm_write
        ? confirmResponse()
        : json(200, answer("Te propongo este reporte.", REPORT_PROPOSAL_TRACE))
    );

  it("Crear reporte envía proposal_id y no reenvía los campos de la propuesta", async () => {
    const fetchMock = proposalThen(() =>
      json(
        200,
        answer("Armé el reporte como borrador.", [
          { tool: "create-report-from-proposal", result: { status: "created", report_id: "r9" } },
        ])
      )
    );
    const { onAgentWrote } = await openProposal(fetchMock);
    fireEvent.click(screen.getByRole("button", { name: "Crear reporte" }));
    expect(await screen.findByText("Armé el reporte como borrador.")).toBeInTheDocument();
    const confirm = agentCalls(fetchMock)[1];
    expect(confirm.proposal_id).toBe("prop-123");
    expect(confirm.confirm_write).toBe(true);
    expect(confirm).not.toHaveProperty("name");
    expect(confirm).not.toHaveProperty("sections");
    expect(onAgentWrote).toHaveBeenCalledTimes(1);
  });

  it.each([410, 409])(
    "con %s explica que la propuesta ya no está disponible, no reintenta solo y no avisa de una escritura",
    async (status) => {
      const fetchMock = proposalThen(() => json(status, { error: "x" }));
      const { onAgentWrote } = await openProposal(fetchMock);
      fireEvent.click(screen.getByRole("button", { name: "Crear reporte" }));
      expect(
        await screen.findByText("Esa propuesta ya no está disponible. Pídele al Asistente que la prepare de nuevo.")
      ).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 20));
      expect(agentCalls(fetchMock)).toHaveLength(2);
      expect(onAgentWrote).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Crear reporte" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
      expect(box()).not.toBeDisabled();
    }
  );

  it("con 403 explica que solo el dueño de la startup puede confirmar", async () => {
    await openProposal(proposalThen(() => json(403, { error: "forbidden" })));
    fireEvent.click(screen.getByRole("button", { name: "Crear reporte" }));
    expect(await screen.findByText(/Solo el dueño de la startup puede confirmar/)).toBeInTheDocument();
  });

  it("con 429 la tarjeta vuelve para confirmar de nuevo y dice cuándo", async () => {
    await openProposal(proposalThen(() => json(429, {}, { "Retry-After": "60" })));
    fireEvent.click(screen.getByRole("button", { name: "Crear reporte" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1 minuto");
    expect(screen.getByRole("button", { name: "Crear reporte" })).toBeInTheDocument();
  });

  it("sin proposal_id (servidor anterior) reenvía la propuesta como antes", async () => {
    const legacyTrace = [
      { tool: "create-report-from-proposal", result: { ...REPORT_PROPOSAL_TRACE[0].result, proposal_id: undefined } },
    ];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      bodyOf(init).confirm_write ? json(200, answer("Listo.")) : json(200, answer("Te propongo este reporte.", legacyTrace))
    );
    await openProposal(fetchMock);
    fireEvent.click(screen.getByRole("button", { name: "Crear reporte" }));
    await screen.findByText("Listo.");
    const confirm = agentCalls(fetchMock)[1];
    expect(confirm).not.toHaveProperty("proposal_id");
    expect(confirm.name).toBe("Board de octubre");
  });
});

describe("Asistente: sesión vencida", () => {
  it("un 401 lleva a /login con ?next= y deja la pregunta guardada para cuando vuelva", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { pathname: "/dashboard", search: "?x=1", assign });
    vi.stubGlobal("fetch", vi.fn(async () => json(401, {})));
    renderPanel();
    type("mi pregunta larga");
    enter();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/dashboard?x=1")}`));
    expect(sessionStorage.getItem("cv.assistant.draft")).toBe("mi pregunta larga");
  });

  it("al volver, recupera la pregunta guardada", () => {
    sessionStorage.setItem("cv.assistant.draft", "mi pregunta larga");
    renderPanel();
    expect(box().value).toBe("mi pregunta larga");
    expect(sessionStorage.getItem("cv.assistant.draft")).toBeNull();
  });
});

describe("Asistente: historial", () => {
  const LIST = { conversations: [{ conversation_id: "k1", title: "Charla vieja", updated_at: "2026-12-09T15:00:00+00:00" }] };

  it("si falla abrir una conversación avisa y Reintentar la vuelve a pedir", async () => {
    let gets = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("list-agent-conversations")) return json(200, LIST);
        if (String(url).includes("get-agent-conversation")) {
          return ++gets === 1
            ? json(500, {})
            : json(200, {
                conversation_id: "k1",
                messages: [
                  { role: "user", content: "pregunta vieja" },
                  { role: "assistant", content: "respuesta vieja" },
                ],
              });
        }
        return json(200, {});
      })
    );
    renderPanel();
    fireEvent.keyDown(screen.getByRole("button", { name: "Historial de conversaciones" }), { key: "Enter" });
    fireEvent.click(await screen.findByText("Charla vieja"));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos abrir esa conversación");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("respuesta vieja")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("si falla la lista de conversaciones ofrece Reintentar y no dice que no hay conversaciones", async () => {
    let lists = 0;
    vi.stubGlobal("fetch", vi.fn(async () => (++lists === 1 ? json(500, {}) : json(200, LIST))));
    renderPanel();
    fireEvent.keyDown(screen.getByRole("button", { name: "Historial de conversaciones" }), { key: "Enter" });
    expect(await screen.findByText("No pudimos cargar tus conversaciones.")).toBeInTheDocument();
    expect(screen.queryByText(/Todavía no tienes conversaciones/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Charla vieja")).toBeInTheDocument();
  });
  it("el menú del historial se dibuja sobre el panel (z-assistant) y muestra la fecha (INV-43)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(200, LIST)));
    renderPanel();
    fireEvent.keyDown(screen.getByRole("button", { name: "Historial de conversaciones" }), { key: "Enter" });
    const item = await screen.findByText("Charla vieja");
    expect(item.closest("[role=menu]")).toHaveClass("z-assistant");
    expect(screen.getByText(/diciembre de 2026/)).toBeInTheDocument();
  });

  it("sin conversaciones muestra el estado vacío", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { conversations: [], total: 0, page: 1, page_size: 20 })));
    renderPanel();
    fireEvent.keyDown(screen.getByRole("button", { name: "Historial de conversaciones" }), { key: "Enter" });
    expect(await screen.findByText("Todavía no tienes conversaciones")).toBeInTheDocument();
  });

  const openHistoryMenu = () =>
    fireEvent.keyDown(screen.getByRole("button", { name: "Historial de conversaciones" }), { key: "Enter" });

  it("D206: el listado no manda surface ni company_id para el founder y pinta conversaciones creadas en otra pantalla", async () => {
    const fetchMock = vi.fn(async () => json(200, { conversations: [{ ...LIST.conversations[0], surface: "metrics" }], total: 1, page: 1, page_size: 20 }));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter>
        
          <PlatformAgentPanel open onOpenChange={() => {}} companyId="c1" surface="founder_roadmap" uiContext={UI} />
        
      </MemoryRouter>
    );
    openHistoryMenu();
    expect(await screen.findByText("Charla vieja")).toBeInTheDocument();
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]), "http://x");
    expect(url.searchParams.has("surface")).toBe(false);
    expect(url.searchParams.has("company_id")).toBe(false);
  });

  it("D206: el investor viendo una startup manda company_id y el del portfolio no", async () => {
    const fetchMock = vi.fn(async () => json(200, LIST));
    vi.stubGlobal("fetch", fetchMock);
    const mount = (surface: "investor_company" | "investor_portfolio", companyId: string | null) =>
      render(
        <MemoryRouter>
          
            <PlatformAgentPanel open onOpenChange={() => {}} companyId={companyId} surface={surface} uiContext={UI} />
          
        </MemoryRouter>
      );
    const first = mount("investor_company", "c9");
    openHistoryMenu();
    await screen.findByText("Charla vieja");
    const u1 = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]), "http://x");
    expect(u1.searchParams.get("company_id")).toBe("c9");
    expect(u1.searchParams.has("surface")).toBe(false);
    first.unmount();
    fetchMock.mockClear();
    mount("investor_portfolio", null);
    openHistoryMenu();
    await screen.findByText("Charla vieja");
    const u2 = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]), "http://x");
    expect(u2.searchParams.has("company_id")).toBe(false);
    expect(u2.searchParams.has("surface")).toBe(false);
  });
});

describe("Asistente: texto visible de la sección Tareas", () => {
  it("el saludo de la superficie founder_roadmap dice tareas y no roadmap", () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(200, {})));
    render(
      <MemoryRouter>
        <PlatformAgentPanel open onOpenChange={() => {}} companyId="c1" surface="founder_roadmap" uiContext={UI} onAgentWrote={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.getByText("Pregúntame sobre tus tareas de fundraising y qué tienes pendiente.")).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/roadmap|tasks/i);
  });
});

describe("Asistente: Escape cierra primero lo que está encima (INV-36)", () => {
  const mountWithClose = () => {
    const onOpenChange = vi.fn();
    render(
      <MemoryRouter>
        <PlatformAgentPanel open onOpenChange={onOpenChange} companyId="c1" surface="founder_dashboard" uiContext={UI} />
      </MemoryRouter>
    );
    return onOpenChange;
  };

  it("Escape cierra el panel", () => {
    const onOpenChange = mountWithClose();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("si un diálogo o menú encima ya atendió el Escape (defaultPrevented), el panel sigue abierto", () => {
    const onOpenChange = mountWithClose();
    const stopFirst = (e: Event) => e.preventDefault();
    document.addEventListener("keydown", stopFirst, true); // Radix escucha en captura y frena el evento
    fireEvent.keyDown(document, { key: "Escape" });
    document.removeEventListener("keydown", stopFirst, true);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("el panel abierto marca <body> con agent-panel-open y la quita al cerrarse", () => {
    const { rerender, unmount } = render(
      <MemoryRouter>
        <PlatformAgentPanel open onOpenChange={() => {}} companyId="c1" surface="founder_dashboard" uiContext={UI} />
      </MemoryRouter>
    );
    expect(document.body.classList.contains("agent-panel-open")).toBe(true);
    rerender(
      <MemoryRouter>
        <PlatformAgentPanel open={false} onOpenChange={() => {}} companyId="c1" surface="founder_dashboard" uiContext={UI} />
      </MemoryRouter>
    );
    expect(document.body.classList.contains("agent-panel-open")).toBe(false);
    unmount();
  });
});

describe("Asistente: respuesta de ubicación", () => {
  it("conserva los pasos numerados en líneas separadas y ofrece abrir la pantalla", async () => {
    const text = "Para crear un batch:\n1. Ve a Conexiones\n2. Toca Administrar batches";
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { ...answer(text), location_route: "/conexiones", location_screen: "Conexiones" })));
    renderPanel();
    type("¿Cómo creo un batch?");
    enter();
    const bubble = await screen.findByText(/Para crear un batch/);
    expect(bubble).toHaveClass("whitespace-pre-line");
    expect(bubble.textContent).toContain("\n2. Toca Administrar batches");
    expect(screen.getByRole("button", { name: "Abrir Conexiones" })).toBeInTheDocument();
  });
});
