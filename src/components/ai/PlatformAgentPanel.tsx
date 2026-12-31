import { ASSISTANT_DRAFT_KEY } from "@/lib/sessionIdentity";
import { AI_NOTICE } from "@/lib/legal";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Sparkles, Send, RotateCcw, History, Pencil, Trash2, MessageSquare, X } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { assistantLocation } from "@/lib/assistantLocation";
import { Button as DsButton } from "@/components/ds";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { surfaceExamples } from "@/lib/assistantExamples";
import { usePlanUsage } from "@/hooks/usePlanUsage";
import { creditAudience, assistantCreditsBlock } from "@/lib/aiCredits";
import { planContactMailto } from "@/lib/plans";
import { AiCreditsIndicator } from "@/components/plan/AiCreditsIndicator";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { InfoRow } from "@/components/InfoRow";
import { QuerySummary } from "@/components/metrics/query-builder/QuerySummary";
import { ASSISTANT_PANEL_ID, useAssistantDocked } from "@/hooks/useAssistantDocked";
import { usePlatformAgent, type AskOptions } from "@/hooks/usePlatformAgent";
import { slugify } from "@/hooks/useMetricPropertyForm";
import { handleMembershipError } from "@/lib/membership";
import { loginUrlWithNext } from "@/lib/financialData";
import { proposalRef, type ProposalRef } from "@/lib/agentProposal";
import { isQuerySpec, type QuerySpec } from "@/lib/querySpec";
import { reportNotes, reportProposals } from "@/lib/reportProposal";
import { cn } from "@/lib/utils";
import { formatWhen } from "@/lib/recordHistory";
import {
  LIST_AGENT_CONVERSATIONS_URL,
  GET_AGENT_CONVERSATION_URL,
  RENAME_AGENT_CONVERSATION_URL,
  DELETE_AGENT_CONVERSATION_URL,
  type PlatformAgentSurface,
  type PlatformAgentUiContext,
  type PlatformAgentMetricFields,
  type PlatformAgentResponse,
  type ObservabilityTraceEntry,
  type ReportProposal,
  type FormulaSyntaxEntry,
  type AgentConversationSummary,
  type ListAgentConversationsResponse,
  type GetAgentConversationResponse,
} from "@/lib/aiInsights";
import {
  SECTION_NOTES_ERROR_TEXT,
  SECTION_NOTES_OUTCOME_TEXT,
  SECTION_NOTES_TOOL,
  sectionNoteProposals,
  sectionNotesSaveOutcome,
  type SectionNotesFields,
} from "@/lib/reportSectionNotes";

type Exchange = {
  question: string;
  response: PlatformAgentResponse;
  // Índices de observability_trace ya resueltos (confirmados o descartados)
  // por el usuario — así una card de confirmación no se puede clickear dos
  // veces ni queda mostrando un estado viejo.
  resolvedTraceIndices: Set<number>;
};

const METRIC_FIELD_LABELS: Record<string, string> = {
  name: "Nombre",
  category: "Categoría",
  metric_type: "Tipo",
  formula_expression: "Fórmula",
  query: "Consulta",
  unit: "Unidad",
  description: "Descripción",
  why_it_matters: "Por qué importa",
  benchmark: "Benchmark",
  input_key: "Campo",
  value_type: "Tipo de valor",
};
const METRIC_TYPE_LABELS: Record<string, string> = { calculated: "Calculada", input: "Dato crudo existente" };

// get-agent-conversation devuelve mensajes planos {role, content} — no el
// PlatformAgentResponse completo (con tool_plan/observability_trace/etc.)
// que solo existe en el momento real de la llamada a /platform-agent. Un
// mensaje histórico se envuelve en esta forma vacía para reusar el mismo
// render de exchanges sin duplicar JSX: los arrays vacíos hacen que todas
// las secciones de acciones (confirmar/crear/etc.) no rendericen nada,
// mostrando solo la burbuja de texto — correcto, esas acciones eran de un
// solo uso en su momento, no se pueden "revivir" desde el historial.
function stubResponseFromHistory(answer: string): PlatformAgentResponse {
  return {
    intent_recognized: "",
    tool_plan: [],
    data_used: [],
    answer,
    pending_clarifications: [],
    action_requests: [],
    observability_trace: [],
    registry: { agent: "", domain: "", tool_count: 0, tools: [] },
  };
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v : undefined;
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : undefined;
}

// Se detecta cada caso de forma estructural (¿tiene proposed? ¿tiene
// report_id/metric_id? ¿tiene formula_expression?) en vez de matchear por
// nombre de tool interno. El objeto a revisar/confirmar viene bajo distinta
// clave según la tool: "proposed" en upsert-metric-definition, o
// "proposed_metric" en add-metric-to-report cuando la métrica todavía no
// existe (sin metric_id — se genera un slug al confirmar, ver
// handleConfirmWrite). Si status es pending_confirmation pero no vino
// ninguno de los dos, igual se arma un objeto mínimo con lo que sí esté en
// result (ej. metric_id/report_id sueltos, caso add-metric-to-report con
// una métrica que ya existe) — nunca se descarta un pending_confirmation en
// silencio solo porque no matchea la clave que esperábamos.
function pendingConfirmations(trace: ObservabilityTraceEntry[]) {
  return trace
    .map((entry, index) => {
      // Las propuestas de reporte tienen tarjeta propia (ver reportProposals).
      // Las notas de sección tienen su propia tarjeta (ver sectionNoteProposals):
      // nunca se confirman como métrica.
      if (
        entry.tool === "create-report-from-proposal" ||
        entry.tool === SECTION_NOTES_TOOL ||
        entry.result?.status !== "pending_confirmation"
      )
        return null;
      const proposed =
        asRecord(entry.result?.proposed) ??
        asRecord(entry.result?.proposed_metric) ??
        Object.fromEntries(Object.entries(entry.result).filter(([k]) => k !== "status"));
      return Object.keys(proposed).length > 0 ? { index, proposed } : null;
    })
    .filter((x): x is { index: number; proposed: Record<string, unknown> } => !!x);
}
// Propuesta emitida por el servidor para la herramienta de ese índice del trace (contrato M5).
function proposalAt(trace: ObservabilityTraceEntry[], index: number): ProposalRef | null {
  return proposalRef(trace[index]?.result);
}
// Borrador de la pregunta: si la sesión vence (401) se redirige a /login y se recupera al volver.
const DRAFT_KEY = ASSISTANT_DRAFT_KEY;
function saveDraft(text: string) {
  try {
    sessionStorage.setItem(DRAFT_KEY, text);
  } catch {
    // sin sessionStorage no hay borrador: la pregunta sigue en el campo
  }
}
function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // nada que limpiar
  }
}
function readDraft(): string {
  try {
    return sessionStorage.getItem(DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}
function createdLinks(trace: ObservabilityTraceEntry[]) {
  return trace
    .map((entry, index) => {
      // status "ok" de upsert-metric-definition (escritura directa, sin
      // pending_confirmation) trae la métrica anidada en result.metric, no
      // metric_id suelto en el nivel de arriba — status "created" de
      // create-report-from-proposal sí trae report_id suelto.
      const nestedMetric = asRecord(entry.result?.metric);
      const status = entry.result?.status;
      return {
        index,
        // Requiere un status explícito de escritura completada, no la mera
        // ausencia de pending_confirmation — esa versión anterior mostraba
        // "Ver métrica" antes de confirmar nada apenas apareció un tool
        // nuevo (propose-metric-edit, 2026-08-14) con un metric_id suelto
        // puramente informativo (identifica de qué métrica se habla, no que
        // se haya escrito) y sin ningún status. Confirmado en vivo.
        done: status === "ok" || status === "created" || status === "added",
        reportId: asString(entry.result?.report_id),
        metricId: asString(entry.result?.metric_id) ?? asString(nestedMetric?.metric_id),
      };
    })
    .filter((x) => x.done && (x.reportId || x.metricId));
}
// Red de seguridad, no la solución principal: ahora existe add-metric-to-report
// para agregar una métrica a un reporte YA EXISTENTE (pedida y deployada
// 2026-08-09), pero mientras no esté verificado en vivo que el agente la
// elige siempre en vez de create-report-from-proposal (que solo crea
// reportes NUEVOS), si en report_editor vuelve un report_id distinto al que
// ya está abierto, se avisa en vez de ofrecer el link como si fuera el
// resultado esperado — puede ser un duplicado por mala interpretación.
function isUnexpectedNewReport(surface: PlatformAgentSurface, uiContext: PlatformAgentUiContext, reportId: string) {
  return surface === "report_editor" && !!uiContext.selectedReportId && reportId !== uiContext.selectedReportId;
}
function formulaPreviews(trace: ObservabilityTraceEntry[]) {
  const seen = new Set<string>();
  return trace
    .map((entry, index) => ({ index, formula: asString(entry.result?.formula_expression), value: entry.result?.value }))
    .filter((x): x is { index: number; formula: string; value: unknown } => !!x.formula)
    // propose-formula y validate-formula suelen traer la misma fórmula en el
    // mismo turno — un solo preview por texto de fórmula, no uno por tool.
    .filter((x) => (seen.has(x.formula) ? false : (seen.add(x.formula), true)));
}
// Mismo criterio que formulaPreviews pero para el objeto query (cambio de
// contrato 2026-08-10, reemplaza a formula_expression para métricas
// calculadas nuevas) — se muestra vía QuerySummary, nunca como <code> crudo.
function queryPreviews(trace: ObservabilityTraceEntry[]) {
  const seen = new Set<string>();
  return trace
    .map((entry, index) => ({ index, query: entry.result?.query }))
    .filter((x): x is { index: number; query: QuerySpec } => isQuerySpec(x.query))
    // propose-query/validate-query/preview-query suelen traer la misma query
    // en el mismo turno — un solo preview por forma de query, no uno por tool.
    .filter((x) => {
      const key = JSON.stringify(x.query);
      return seen.has(key) ? false : (seen.add(key), true);
    });
}
// Duplicado detectado (cambio de contrato 2026-08-14): el paso de
// upsert-metric-definition trae result.existing_metric_id (+ opcional
// result.proposed_query) en vez de pending_confirmation directo. El texto
// explicativo va por pending_clarifications, no acá — esto solo da los IDs
// para las dos acciones (ver handleUseExisting/handleCreateDuplicateAnyway).
function duplicateSuggestions(trace: ObservabilityTraceEntry[]) {
  return trace
    .map((entry, index) => {
      const existingMetricId = asString(entry.result?.existing_metric_id);
      if (!existingMetricId) return null;
      const proposedQuery = isQuerySpec(entry.result?.proposed_query) ? (entry.result.proposed_query as QuerySpec) : null;
      return { index, existingMetricId, proposedQuery };
    })
    .filter((x): x is { index: number; existingMetricId: string; proposedQuery: QuerySpec | null } => !!x);
}

const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function periodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month || month < 1 || month > 12) return period;
  return `${MONTHS_ES[month - 1]} ${year}`;
}

// Tarjeta de confirmación de un reporte propuesto por el agente: nombre,
// período y secciones tal cual vienen en result.proposed. "Crear reporte"
// confirma; "Cambiar algo" descarta la propuesta y deja el pedido original
// en el textarea para que el usuario lo corrija.
function ReportProposalCard({
  proposal,
  onCreate,
  onRevise,
}: {
  proposal: ReportProposal;
  onCreate: () => void;
  onRevise: () => void;
}) {
  return (
    <div className="w-full max-w-bubble rounded-btn border border-border-strong bg-surface-sidebar p-3 space-y-2">
      <p className="text-xs uppercase tracking-normal text-text-secondary">Reporte propuesto</p>
      <p className="text-base font-medium text-text">{proposal.name}</p>
      <p className="text-xs text-text-secondary">Período: {periodLabel(proposal.period)}</p>
      <ul className="divide-y divide-border border-t border-border">
        {proposal.sections.map((section, i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-2 text-xs">
            <span className="text-text">{section.title || "Sección sin título"}</span>
            <span className="text-text-secondary tabular-nums shrink-0">
              {section.metric_ids.length} {section.metric_ids.length === 1 ? "métrica" : "métricas"}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-text-secondary">Se crea como borrador. Puedes editarlo después.</p>
      <div className="flex items-center gap-2 pt-1">
        <Button size="sm" onClick={onCreate}>
          Crear reporte
        </Button>
        <Button size="sm" variant="ghost" onClick={onRevise}>
          Cambiar algo
        </Button>
      </div>
    </div>
  );
}

// Copy por surface — extendido con las 4 superficies nuevas del rediseño
// Investor (2026-08-24), que antes caían en el copy genérico de founder
// ("creá una métrica de churn...", sin sentido parado en Overview/Reporting/
// Data Room/Tasks). investor_company y el resto de founder quedan igual que
// antes, sin tocar comportamiento ya verificado.
function surfaceDescription(surface: PlatformAgentSurface): string {
  switch (surface) {
    case "metrics":
      return "Pregúntame sobre el estado financiero de tu startup.";
    case "investor_portfolio":
    case "investor_overview":
      return "Cuéntame qué necesitas saber sobre las startups de tu portfolio.";
    case "investor_reporting":
      return "Pregúntame sobre el estado de reporting de tus startups.";
    case "investor_data_room":
      return "Pregúntame sobre los documentos de tu portfolio.";
    case "investor_tasks":
      return "Pregúntame sobre las tareas pendientes de tu portfolio.";
    case "founder_dashboard":
      return "Pregúntame cómo viene tu startup, qué cambió y qué deberías priorizar.";
    case "founder_roadmap":
      return "Pregúntame sobre tus tareas de fundraising y qué tienes pendiente.";
    case "founder_data_room":
      return "Pregúntame sobre los documentos de tu Data Room.";
    case "report_editor":
      return "Pregúntame sobre este reporte o pídeme que agregue una métrica.";
    case "admin_dashboard":
      return "Pregúntame sobre el estado agregado de la plataforma.";
    default:
      return "Cuéntame qué necesitas: puedo responder dudas, proponer una métrica o armarte un reporte.";
  }
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string | null;
  surface: PlatformAgentSurface;
  uiContext: PlatformAgentUiContext;
  formulaSyntax?: FormulaSyntaxEntry[];
  metricFields?: PlatformAgentMetricFields;
  onAgentWrote?: () => void;
  // Solo surface "investor_portfolio": acota la pregunta a estas companies
  // del portfolio (ausente/vacío = todo el portfolio conectado del fondo).
  companyIds?: string[];
};

/**
 * Punto de entrada único al agente operativo (POST /platform-agent) — mismo
 * componente en las 5 superficies que soporta backend, cambia surface/
 * uiContext según desde dónde se abre. Reemplaza los viejos flujos puntuales
 * (MetricsAssistant, "Generar con IA", "Explicar", "Sugerir métricas"): acá
 * el agente no solo contesta, también puede escribir (con confirmación
 * explícita) o crear un reporte directamente. Nota (2026-08-08, confirmado
 * por backend): todavía no existe una tool para agregar una métrica a un
 * reporte YA EXISTENTE — un pedido así en report_editor puede terminar
 * creando un reporte duplicado (ver isUnexpectedNewReport más abajo).
 */
export function PlatformAgentPanel({
  open,
  onOpenChange,
  companyId,
  surface,
  uiContext,
  formulaSyntax,
  metricFields,
  onAgentWrote,
  companyIds,
}: Props) {
  const navigate = useNavigate();
  const { ask, asking } = usePlatformAgent(companyId, surface);
  const { data: planData, role: authRole, isOwner: authIsOwner, invalidate: invalidatePlan } = usePlanUsage();
  // Cada pregunta consume un crédito de IA: sin Asistente o sin cupo no se ofrecen ejemplos para enviar.
  const creditState = planData?.ai_credits?.state;
  const blocked = assistantCreditsBlock(planData?.ai_credits?.state, creditAudience(authRole, authIsOwner));
  const examplesAvailable = creditState !== "exhausted" && creditState !== "unavailable" && !blocked;
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const [question, setQuestion] = useState("");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  // Motivo del último fallo (pregunta, confirmación o historial) con su acción de reintento, si corresponde.
  const [failure, setFailure] = useState<{ message: string; retry?: () => void } | null>(null);
  // Bloquea el doble envío aun antes de que `asking` se refleje en el render (dos Enter seguidos, doble clic).
  const inFlight = useRef(false);

  // Historial de chats múltiples (contrato 2026-09-11) — conversationId
  // null significa "todavía no se le mandó ninguna pregunta a este chat":
  // la próxima pregunta manda new_conversation:true y arranca uno nuevo del
  // lado del backend. Una vez que llega un conversation_id en la respuesta,
  // las preguntas siguientes lo reusan para seguir la misma conversación.
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conversations, setConversations] = useState<AgentConversationSummary[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [conversationsError, setConversationsError] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AgentConversationSummary | null>(null);
  const [deletingConversation, setDeletingConversation] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Panel acoplado, no modal (ver comentario junto al JSX de más abajo): en
  // vez de un scrim que bloquea el resto de la página, achica el contenido
  // (el que va debajo de la barra superior, que queda quieta) corriéndole el margen derecho — mismo patrón que el mockup aprobado
  // (body.agent-expanded), vía una clase en <body> para que esto funcione
  // sin importar en qué punto del árbol esté montado este panel (acá en
  // AppLayout, o el propio de ReportEditor.tsx).
  useAssistantDocked(open);

  // Ya no hay Radix Dialog que mueva el foco solo al abrir/cerrar (panel no
  // modal) — se hace a mano: entra al botón de cerrar al abrir.
  useEffect(() => {
    if (open) closeBtnRef.current?.focus();
  }, [open]);

  // Al pasar al bloque informativo se limpia el fallo anterior: ya no hay nada que reintentar.
  const isBlocked = !!blocked;
  // La caja se desmonta: el foco pasa al bloque para que teclado y lector sigan en el mismo punto (solo al cambiar, no al abrir).
  const blockRef = useRef<HTMLDivElement>(null);
  const wasBlocked = useRef(isBlocked);
  useEffect(() => {
    if (isBlocked) setFailure(null);
    if (isBlocked && !wasBlocked.current) blockRef.current?.focus();
    wasBlocked.current = isBlocked;
  }, [isBlocked]);

  // Al abrir se vuelve a pedir el plan: si el admin ya cargó el tope, el panel lo sabe sin recargar la página.
  const invalidatePlanRef = useRef(invalidatePlan);
  invalidatePlanRef.current = invalidatePlan;
  useEffect(() => {
    if (open) invalidatePlanRef.current();
  }, [open]);

  // Si la sesión venció a mitad de una pregunta, al volver se recupera lo que se había escrito.
  useEffect(() => {
    if (!open) return;
    const draft = readDraft();
    if (!draft) return;
    clearDraft();
    setQuestion((cur) => (cur.trim() ? cur : draft));
  }, [open]);

  const send = async (text: string, opts?: { confirmDuplicate?: boolean }) => {
    const q = text.trim();
    if (!q || inFlight.current) return;
    inFlight.current = true;
    setFailure(null);
    setQuestion((cur) => (cur.trim() === q ? "" : cur));
    setPendingQuestion(q);
    saveDraft(q);
    const result = await ask(q, {
      uiContext,
      formulaSyntax,
      metricFields,
      confirmDuplicate: opts?.confirmDuplicate,
      companyIds,
      conversationId: conversationId ?? undefined,
      newConversation: !conversationId,
    });
    inFlight.current = false;
    setPendingQuestion(null);
    if ("failure" in result) {
      // Lo escrito vuelve al campo (sin pisar lo que la persona haya empezado a escribir) y se ofrece reintentar.
      // Con 401 el borrador queda guardado para recuperarlo después de iniciar sesión.
      if (result.failure.status !== 401) clearDraft();
      setQuestion((cur) => (cur.trim() ? cur : q));
      // Un fallo de créditos no se reintenta: se vuelve a pedir el plan y el panel pasa al bloque informativo.
      if (result.failure.credit) invalidatePlan();
      setFailure({ message: result.failure.message, retry: result.failure.kind === "retry" ? () => void send(q, opts) : undefined });
      return;
    }
    clearDraft();
    const { response } = result;
    if (response.conversation_id && response.conversation_id !== conversationId) {
      setConversationId(response.conversation_id);
    }
    setExchanges((prev) => [...prev, { question: q, response, resolvedTraceIndices: new Set() }]);
  };

  const handleAsk = () => send(question);

  const resolveTrace = (exchangeIdx: number, traceIdx: number) => {
    setExchanges((prev) =>
      prev.map((ex, i) =>
        i === exchangeIdx ? { ...ex, resolvedTraceIndices: new Set(ex.resolvedTraceIndices).add(traceIdx) } : ex
      )
    );
  };

  const unresolveTrace = (exchangeIdx: number, traceIdx: number) => {
    setExchanges((prev) =>
      prev.map((ex, i) => {
        if (i !== exchangeIdx) return ex;
        const next = new Set(ex.resolvedTraceIndices);
        next.delete(traceIdx);
        return { ...ex, resolvedTraceIndices: next };
      })
    );
  };

  const handleUseExisting = (exchangeIdx: number, traceIdx: number, metricId: string) => {
    resolveTrace(exchangeIdx, traceIdx);
    onOpenChange(false);
    navigate(`/metrics/${metricId}`);
  };

  const handleCreateDuplicateAnyway = (exchangeIdx: number, traceIdx: number, question: string) => {
    resolveTrace(exchangeIdx, traceIdx);
    void send(question, { confirmDuplicate: true });
  };

  // Con historial de chats múltiples ya no hace falta un round-trip vacío
  // al servidor para "vaciar" — alcanza con soltar el conversationId actual,
  // la próxima pregunta real arranca uno nuevo (new_conversation:true).
  const handleNewConversation = () => {
    setFailure(null);
    setExchanges([]);
    setQuestion("");
    setPendingQuestion(null);
    setConversationId(null);
  };

  const redirectToLogin = () =>
    window.location.assign(loginUrlWithNext(`${window.location.pathname}${window.location.search}`));

  const loadConversations = async () => {
    setLoadingConversations(true);
    setConversationsError(false);
    try {
      // D206: el historial no se acota por pantalla (sin `surface`): el servidor lista todas las conversaciones
      // de la persona según su rol. Solo el investor viendo una startup concreta pide esa startup con company_id;
      // founder y admin se resuelven por la sesión y el investor sin startup pide las del portfolio.
      const params = new URLSearchParams();
      if (surface === "investor_company" && companyId) params.set("company_id", companyId);
      const res = await fetch(`${LIST_AGENT_CONVERSATIONS_URL}?${params.toString()}`, { credentials: "include" });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as ListAgentConversationsResponse;
      setConversations(data.conversations ?? []);
    } catch {
      // Un error no es "no tienes conversaciones": se muestra con Reintentar dentro del menú.
      setConversationsError(true);
    } finally {
      setLoadingConversations(false);
    }
  };

  const openHistory = (open: boolean) => {
    setHistoryOpen(open);
    if (open) void loadConversations();
  };

  const loadConversation = async (id: string) => {
    setHistoryOpen(false);
    setFailure(null);
    setLoadingConversation(true);
    try {
      const res = await fetch(`${GET_AGENT_CONVERSATION_URL}?conversation_id=${encodeURIComponent(id)}`, {
        credentials: "include",
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as GetAgentConversationResponse;
      // Los mensajes vienen planos (role/content) — se emparejan de a
      // user→assistant para reusar el mismo Exchange[] que arma send().
      const loaded: Exchange[] = [];
      let pendingUserText: string | null = null;
      for (const m of data.messages ?? []) {
        if (m.role === "user") {
          pendingUserText = m.content;
        } else if (pendingUserText !== null) {
          loaded.push({ question: pendingUserText, response: stubResponseFromHistory(m.content), resolvedTraceIndices: new Set() });
          pendingUserText = null;
        }
      }
      setExchanges(loaded);
      setConversationId(data.conversation_id);
      setQuestion("");
      setPendingQuestion(null);
    } catch {
      // Se conserva lo que había en pantalla y se ofrece reintentar esa misma conversación.
      setFailure({ message: "No pudimos abrir esa conversación.", retry: () => void loadConversation(id) });
    } finally {
      setLoadingConversation(false);
    }
  };

  const startRename = (c: AgentConversationSummary) => {
    setRenamingId(c.conversation_id);
    setRenameDraft(c.title);
  };

  const submitRename = async () => {
    if (!renamingId) return;
    const title = renameDraft.trim();
    if (!title) return;
    try {
      const res = await fetch(RENAME_AGENT_CONVERSATION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: renamingId, title }),
      });
      if (await handleMembershipError(res)) return;
      setConversations((prev) => prev.map((c) => (c.conversation_id === renamingId ? { ...c, title } : c)));
      setRenamingId(null);
    } catch {
      toast.error("No se pudo renombrar la conversación");
    }
  };

  const confirmDeleteConversation = async () => {
    if (!deleteTarget) return;
    setDeletingConversation(true);
    try {
      const res = await fetch(DELETE_AGENT_CONVERSATION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: deleteTarget.conversation_id }),
      });
      if (await handleMembershipError(res)) return;
      setConversations((prev) => prev.filter((c) => c.conversation_id !== deleteTarget.conversation_id));
      if (conversationId === deleteTarget.conversation_id) handleNewConversation();
      toast.success("Conversación eliminada");
    } catch {
      toast.error("No se pudo eliminar la conversación");
    } finally {
      setDeletingConversation(false);
      setDeleteTarget(null);
    }
  };

  // Confirmación de una escritura del Asistente. Con la propuesta del servidor (proposal_id) solo viaja el id:
  // el servidor ejecuta los parámetros que guardó, no los que reenvíe el cliente. Sin proposal_id (servidor
  // anterior) se reenvía el payload como antes.
  // Si la propuesta venció o ya se usó (404/409/410) o no hay permiso (403), la tarjeta no vuelve: se explica en
  // la conversación. Con un fallo que sí admite otro intento (red, 429, 5xx) la tarjeta vuelve para confirmar de nuevo.
  const confirmCall = async (
    exchangeIdx: number,
    traceIdx: number,
    labels: { pending: string; question: string },
    proposal: ProposalRef | null,
    legacyOpts: Partial<AskOptions>,
    commonOpts: Partial<AskOptions> = {}
  ): Promise<PlatformAgentResponse | null> => {
    if (inFlight.current) return null;
    inFlight.current = true;
    setFailure(null);
    resolveTrace(exchangeIdx, traceIdx);
    setPendingQuestion(labels.pending);
    const result = await ask("", {
      uiContext,
      formulaSyntax,
      confirmWrite: true,
      ...commonOpts,
      ...(proposal ? { proposalId: proposal.id } : legacyOpts),
      conversationId: conversationId ?? undefined,
      newConversation: !conversationId,
    });
    inFlight.current = false;
    setPendingQuestion(null);
    if (!("failure" in result)) {
      const { response } = result;
      if (response.conversation_id && response.conversation_id !== conversationId) {
        setConversationId(response.conversation_id);
      }
      return response;
    }
    const f = result.failure;
    if (f.kind === "retry") {
      unresolveTrace(exchangeIdx, traceIdx);
      setFailure({ message: f.message });
    } else {
      setExchanges((prev) => [
        ...prev,
        { question: labels.question, response: stubResponseFromHistory(f.message), resolvedTraceIndices: new Set() },
      ]);
    }
    return null;
  };

  const handleConfirmWrite = async (
    exchangeIdx: number,
    traceIdx: number,
    proposed: Record<string, unknown>,
    proposal: ProposalRef | null
  ) => {
    // Backend confirmó (2026-08-08): el confirm_write NO necesita repetir
    // question/conversation_history. add-metric-to-report con una métrica nueva manda proposed_metric SIN
    // metric_id (ver pendingConfirmations): sin proposal_id el frontend genera el slug acá, mismo patrón que
    // useMetricPropertyForm.slugify, sin chequeo de colisión contra el catálogo.
    const metricId =
      asString(proposed.metric_id) ?? (asString(proposed.name) ? slugify(String(proposed.name)) : undefined);
    const response = await confirmCall(exchangeIdx, traceIdx, { pending: "Confirmando…", question: "Confirmar" }, proposal, {
      metricFields: { ...proposed, ...(metricId ? { metric_id: metricId } : {}) } as PlatformAgentMetricFields,
    }, { reportId: uiContext.selectedReportId ?? undefined });
    if (response) {
      setExchanges((prev) => [...prev, { question: "Confirmado", response, resolvedTraceIndices: new Set() }]);
      onAgentWrote?.();
    }
  };

  // Nota de sección propuesta por el agente: no se guarda hasta confirmar. Sin proposal_id se reenvían exactos
  // report_id, section_index, notes, section_title y expected_updated_at; si el reporte cambió después, el
  // backend responde conflict y no se guarda nada.
  const handleConfirmNotes = async (
    exchangeIdx: number,
    traceIdx: number,
    fields: SectionNotesFields,
    proposal: ProposalRef | null
  ) => {
    const response = await confirmCall(exchangeIdx, traceIdx, { pending: "Guardando la nota…", question: "Guardar nota" }, proposal, {
      notesFields: fields,
    });
    if (!response) return;
    // El texto sale del resultado real: solo "saved" dice que la nota quedó guardada.
    const outcome = sectionNotesSaveOutcome(response.observability_trace ?? []);
    const text = outcome ? SECTION_NOTES_OUTCOME_TEXT[outcome.kind] : SECTION_NOTES_ERROR_TEXT;
    setExchanges((prev) => [
      ...prev,
      { question: "Guardar nota", response: stubResponseFromHistory(text), resolvedTraceIndices: new Set() },
    ]);
    if (outcome?.kind === "saved") onAgentWrote?.();
  };

  // Confirmación de un reporte propuesto. Sin proposal_id se reenvía EXACTO lo que vino en result.proposed.
  const handleConfirmReportCreate = async (
    exchangeIdx: number,
    traceIdx: number,
    reportProposal: ReportProposal,
    proposal: ProposalRef | null
  ) => {
    const response = await confirmCall(exchangeIdx, traceIdx, { pending: "Creando el reporte…", question: "Crear reporte" }, proposal, {
      reportFields: reportProposal,
    });
    if (response) {
      setExchanges((prev) => [...prev, { question: "Crear reporte", response, resolvedTraceIndices: new Set() }]);
      onAgentWrote?.();
    }
  };

  const handleReviseReport = (exchangeIdx: number, traceIdx: number) => {
    resolveTrace(exchangeIdx, traceIdx);
    setQuestion(exchanges[exchangeIdx]?.question ?? "");
  };

  const handleDiscard = (exchangeIdx: number, traceIdx: number) => resolveTrace(exchangeIdx, traceIdx);

  const handleOpenChange = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setExchanges([]);
      setQuestion("");
      setConversationId(null);
    }
  };

  // Escape cierra el panel desde cualquier foco mientras está abierto, no solo
  // cuando el foco está adentro. Un Escape dentro de un campo (renombrar) se
  // frena antes de llegar acá.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // Un diálogo o menú de Radix abierto encima ya atendió este Escape (frena el evento con preventDefault): cierra
      // primero lo que está encima y el panel sigue abierto.
      if (e.key === "Escape" && !e.defaultPrevented) handleOpenChange(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Al cerrar, el foco vuelve al control que abrió el panel. Si no, al volverse
  // inert el panel el foco queda en <body> y el teclado pierde el lugar.
  // useLayoutEffect para capturar el origen antes de que el panel mueva el foco
  // a su propio campo (ese movimiento corre en un useEffect).
  const openerRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) openerRef.current = document.activeElement as HTMLElement | null;
  }, [open]);
  useEffect(() => {
    if (!open && openerRef.current) {
      const opener = openerRef.current;
      // Si quien lo abrió ya no está (la ficha de métrica se cierra al preguntar), el foco vuelve al botón "Asistente" del
      // encabezado, que controla este panel (mismo criterio que restore-focus.ts); si no, caería en <body>.
      const target = opener.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>(`[aria-controls="${ASSISTANT_PANEL_ID}"]`);
      target?.focus();
      openerRef.current = null;
    }
  }, [open]);

  return (
    <>
    {/* Panel acoplado, no modal: sin scrim, se desliza desde el borde
        derecho y achica el contenido en vez de taparlo (ver useEffect de
        agent-panel-open más arriba). Reemplaza al Sheet/Dialog modal de
        antes — ese patrón dejaba un bug real en vivo (2026-09-10): abrir el
        Asistente desde adentro de otro diálogo apilaba dos scrims y
        bloqueaba toda interacción. Siempre montado (nunca open && (...))
        para que la transición de deslizamiento tenga algo que animar la
        primera vez que se abre, igual que el mockup aprobado. */}
    <aside
      ref={panelRef}
      id={ASSISTANT_PANEL_ID}
      aria-label="Asistente"
      aria-hidden={!open}
      {...(open ? {} : { inert: "" })}
      className={cn(
        // top-header (no inset-y-0) para no taparle al header sus propios
        // botones (Buscar/tema/avatar) — el header es sticky z-40, este
        // panel es z-assistant y antes arrancaba en y=0, tapándolo por completo
        // en cualquier ancho de pantalla, no solo mobile.
        "fixed top-header bottom-0 right-0 z-assistant flex w-full flex-col gap-0 border-l border-border bg-bg transition-transform duration-200 motion-reduce:transition-none sm:w-assistant sm:max-w-assistant",
        open ? "translate-x-0 shadow-float" : "translate-x-full pointer-events-none"
      )}
    >
        <div className="px-4 py-3 border-b border-border shrink-0 text-left">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Sparkles size={16} className="text-text" aria-hidden="true" />
              Asistente
            </h2>
            <div className="flex items-center gap-1">
              <DropdownMenu open={historyOpen} onOpenChange={openHistory}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" aria-label="Historial de conversaciones">
                    <History size={14} aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                {/* z-assistant: sin él el menú (z-50) se abre detrás del panel (z-70) y el historial parece vacío (INV-43). */}
                <DropdownMenuContent align="end" className="z-assistant w-surface-xs max-h-list overflow-y-auto p-2">
                  <p className="text-xs font-medium text-text-secondary px-2 py-2">Chats recientes</p>
                  {loadingConversations ? (
                    <p className="text-xs text-text-secondary px-2 py-2">Cargando…</p>
                  ) : conversationsError ? (
                    <div role="alert" className="px-2 py-2 space-y-2">
                      <p className="text-xs text-text">No pudimos cargar tus conversaciones.</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-control-touch"
                        onClick={(e) => {
                          e.preventDefault();
                          void loadConversations();
                        }}
                      >
                        Reintentar
                      </Button>
                    </div>
                  ) : conversations.length === 0 ? (
                    <p className="text-xs text-text-secondary px-2 py-2">Todavía no tienes conversaciones</p>
                  ) : (
                    conversations.map((c) => (
                      <div key={c.conversation_id} className="group flex items-center gap-1 rounded-btn hover:bg-surface-sidebar px-1">
                        {renamingId === c.conversation_id ? (
                          <input
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void submitRename();
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                setRenamingId(null);
                              }
                            }}
                            onBlur={() => void submitRename()}
                            className="flex-1 min-w-0 text-xs px-2 py-2 bg-transparent border-b border-border focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => void loadConversation(c.conversation_id)}
                            className="flex-1 min-w-0 flex items-center gap-2 text-left text-xs px-2 py-2"
                          >
                            <MessageSquare size={12} className="shrink-0 text-text-secondary" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{c.title}</span>
                              {c.updated_at && formatWhen(c.updated_at, null) && (
                                <span className="block text-text-secondary">{formatWhen(c.updated_at, null)}</span>
                              )}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Renombrar "${c.title}"`}
                          className="shrink-0 p-1 rounded-btn opacity-0 group-hover:opacity-100 text-text-secondary hover:text-text"
                          onClick={() => startRename(c)}
                        >
                          <Pencil size={11} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Eliminar "${c.title}"`}
                          className="shrink-0 p-1 rounded-btn opacity-0 group-hover:opacity-100 text-text-secondary hover:text-danger"
                          onClick={() => {
                            setHistoryOpen(false);
                            setDeleteTarget(c);
                          }}
                        >
                          <Trash2 size={11} aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              {exchanges.length > 0 && (
                <Button variant="ghost" size="sm" onClick={handleNewConversation}>
                  <RotateCcw size={12} className="mr-2" aria-hidden="true" /> Nueva conversación
                </Button>
              )}
              <Button ref={closeBtnRef} variant="ghost" size="sm" aria-label="Cerrar Asistente" title="Cerrar (Esc)" onClick={() => handleOpenChange(false)}>
                <X size={14} aria-hidden="true" />
              </Button>
            </div>
          </div>
          {!blocked && <p className="text-xs text-text-secondary mt-2">{surfaceDescription(surface)}</p>}
          {/* D120: aviso fijo, siempre visible antes del primer mensaje y sin interruptor. */}
          <p className="text-xs text-text-secondary mt-1" data-testid="ai-notice">{AI_NOTICE}</p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {blocked && (
            <div ref={blockRef} tabIndex={-1} data-testid="ai-credits-block" className="space-y-3 outline-none">
              <p role="status" className="text-base text-text">{blocked.message}</p>
              {blocked.contact && (
                <DsButton size="sm" variant="secondary" asChild>
                  <a href={planContactMailto("Consultas de IA del Asistente")}>Escribir al equipo</a>
                </DsButton>
              )}
            </div>
          )}
          {loadingConversation && <p className="text-base text-text-secondary">Cargando conversación…</p>}

          {!loadingConversation && exchanges.length === 0 && !pendingQuestion && (
            examplesAvailable && (
              <div className="space-y-2" data-testid="ai-examples">
                <p className="text-base text-text-secondary">Prueba con una de estas preguntas o escribe la tuya.</p>
                <div className="flex flex-wrap gap-2">
                  {surfaceExamples(surface, companyIds).map((ex) => (
                    <Button
                      key={ex}
                      variant="outline"
                      size="sm"
                      disabled={asking}
                      className="h-auto min-h-btn-sm py-1 whitespace-normal text-left"
                      onClick={() => {
                        setQuestion(ex);
                        questionRef.current?.focus();
                      }}
                    >
                      {ex}
                    </Button>
                  ))}
                </div>
              </div>
            )
          )}

          {exchanges.map((ex, exchangeIdx) => {
            const trace = ex.response.observability_trace ?? [];
            const pending = pendingConfirmations(trace).filter((p) => !ex.resolvedTraceIndices.has(p.index));
            const notes = sectionNoteProposals(trace).filter((p) => !ex.resolvedTraceIndices.has(p.index));
            const allCreated = createdLinks(trace);
            const unexpectedReports = allCreated.filter((c) => c.reportId && isUnexpectedNewReport(surface, uiContext, c.reportId));
            const created = allCreated.filter((c) => !unexpectedReports.includes(c));
            const previews = formulaPreviews(trace);
            const queries = queryPreviews(trace);
            const duplicates = duplicateSuggestions(trace).filter((d) => !ex.resolvedTraceIndices.has(d.index));
            const location = assistantLocation(ex.response.location_route, ex.response.location_screen);
            return (
              <div key={exchangeIdx} className="space-y-2">
                <div className="flex justify-end">
                  <p className="max-w-bubble rounded-btn rounded-br-btn bg-btn-primary-bg text-btn-primary-text px-4 py-2 text-base">
                    {ex.question}
                  </p>
                </div>
                <div className="flex flex-col items-start gap-2">
                  <div className="max-w-bubble rounded-btn rounded-bl-btn bg-surface-sidebar border border-border px-4 py-2 whitespace-pre-line text-base text-text">
                    {ex.response.answer}
                  </div>

                  {ex.response.pending_clarifications.map((text, i) => (
                    <div
                      key={`cl-${i}`}
                      className="max-w-bubble rounded-btn rounded-bl-btn bg-warning-subtle border border-warning-border px-4 py-2 text-base text-text"
                    >
                      {text}
                    </div>
                  ))}

                  {duplicates.map(({ index, existingMetricId, proposedQuery }) => (
                    <div
                      key={`d-${index}`}
                      className="w-full max-w-bubble rounded-btn border border-warning-border bg-warning-subtle p-3 space-y-2"
                    >
                      {proposedQuery && (
                        <div className="pb-2 mb-1 border-b border-border">
                          <p className="text-xs uppercase tracking-normal text-text-secondary mb-1">
                            Consulta que se iba a proponer
                          </p>
                          <QuerySummary query={proposedQuery} className="text-xs" />
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => handleUseExisting(exchangeIdx, index, existingMetricId)}>
                          Usar la métrica existente
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCreateDuplicateAnyway(exchangeIdx, index, ex.question)}
                        >
                          Crear una nueva de todos modos
                        </Button>
                      </div>
                    </div>
                  ))}

                  {previews.map(({ index, formula, value }) => (
                    <div key={`f-${index}`} className="w-full max-w-bubble rounded-btn bg-surface-sidebar border border-border p-3">
                      <p className="text-xs uppercase tracking-normal text-text-secondary mb-1">Fórmula propuesta</p>
                      <code className="block font-mono text-xs text-text break-all">{formula}</code>
                      {typeof value === "number" && (
                        <p className="text-xs text-text-secondary mt-2">Con los datos actuales da {value}.</p>
                      )}
                    </div>
                  ))}

                  {queries.map(({ index, query }) => (
                    <div key={`q-${index}`} className="w-full max-w-bubble rounded-btn bg-surface-sidebar border border-border p-3">
                      <p className="text-xs uppercase tracking-normal text-text-secondary mb-1">Consulta propuesta</p>
                      <QuerySummary query={query} className="text-xs" />
                    </div>
                  ))}

                  {reportProposals(trace)
                    .filter(({ index }) => !ex.resolvedTraceIndices.has(index))
                    .map(({ index, proposal }) => (
                      <ReportProposalCard
                        key={`rp-${index}`}
                        proposal={proposal}
                        onCreate={() => handleConfirmReportCreate(exchangeIdx, index, proposal, proposalAt(trace, index))}
                        onRevise={() => handleReviseReport(exchangeIdx, index)}
                      />
                    ))}

                  {reportNotes(trace).map((text, i) => (
                    <div
                      key={`rn-${i}`}
                      className="w-full max-w-bubble rounded-btn border border-warning-border bg-warning-subtle p-3 text-xs text-text"
                    >
                      {text}
                    </div>
                  ))}

                  {notes.map(({ index, fields }) => (
                    <div
                      key={`n-${index}`}
                      className="w-full max-w-bubble rounded-btn border border-border-strong bg-surface-sidebar p-3 space-y-1"
                    >
                      <p className="text-xs font-medium text-text mb-1">Revisa la propuesta antes de guardar</p>
                      <p className="text-xs text-text-secondary">
                        Sección: {fields.section_title?.trim() || `${fields.section_index + 1}`}
                      </p>
                      <p className="text-base whitespace-pre-line">{fields.notes ?? "Sin nota"}</p>
                      <div className="flex items-center gap-2 pt-2">
                        <Button size="sm" onClick={() => handleConfirmNotes(exchangeIdx, index, fields, proposalAt(trace, index))}>
                          Guardar nota
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDiscard(exchangeIdx, index)}>
                          Descartar
                        </Button>
                      </div>
                    </div>
                  ))}

                  {pending.map(({ index, proposed }) => {
                    const proposedQuery = isQuerySpec(proposed.query) ? proposed.query : null;
                    return (
                    <div
                      key={`p-${index}`}
                      className="w-full max-w-bubble rounded-btn border border-border-strong bg-surface-sidebar p-3 space-y-1"
                    >
                      <p className="text-xs font-medium text-text mb-1">Propuesta, revisa antes de confirmar</p>
                      {proposedQuery && (
                        <div className="pb-2 mb-1 border-b border-border">
                          <p className="text-xs uppercase tracking-normal text-text-secondary mb-1">Consulta</p>
                          <QuerySummary query={proposedQuery} className="text-xs" />
                        </div>
                      )}
                      <div className="divide-y divide-border">
                        {Object.entries(proposed)
                          .filter(([k, v]) => k !== "query" && asString(v) !== undefined)
                          .map(([key, v]) => (
                            <InfoRow
                              key={key}
                              label={METRIC_FIELD_LABELS[key] ?? key}
                              value={
                                key === "metric_type"
                                  ? (METRIC_TYPE_LABELS[String(v)] ?? String(v))
                                  : key === "formula_expression"
                                    ? <code className="font-mono text-xs">{String(v)}</code>
                                    : String(v)
                              }
                            />
                          ))}
                      </div>
                      <div className="flex items-center gap-2 pt-2">
                        <Button size="sm" onClick={() => handleConfirmWrite(exchangeIdx, index, proposed, proposalAt(trace, index))}>
                          Confirmar
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDiscard(exchangeIdx, index)}>
                          Descartar
                        </Button>
                      </div>
                    </div>
                    );
                  })}

                  {unexpectedReports.map(({ index, reportId }) => (
                    <div
                      key={`w-${index}`}
                      className="w-full max-w-bubble rounded-btn border border-warning-border bg-warning-subtle p-3 space-y-2"
                    >
                      <p className="text-xs text-text">
                        Esto creó un reporte nuevo en vez de agregarlo al que tenías abierto: el asistente todavía
                        no puede editar un reporte existente. Puede que sea un duplicado, revísalo antes de
                        compartirlo. Para agregar una métrica a este reporte usa el selector "Agregar métrica a esta
                        sección" más abajo.
                      </p>
                      <Button size="sm" variant="outline" onClick={() => navigate(`/reporting/${reportId}`)}>
                        Ver reporte nuevo
                      </Button>
                    </div>
                  ))}

                  {created.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {created.map(({ index, reportId, metricId }) => (
                        <Button
                          key={`c-${index}`}
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(reportId ? `/reporting/${reportId}` : `/metrics/${metricId}`)}
                        >
                          {reportId ? "Ver reporte" : "Ver métrica"}
                        </Button>
                      ))}
                    </div>
                  )}

                  {location && (
                    <Button size="sm" variant="outline" onClick={() => navigate(location.to)}>
                      Abrir {location.name}
                    </Button>
                  )}

                  {ex.response.action_requests.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {ex.response.action_requests.map((label, i) => (
                        <Badge
                          key={i}
                          variant="outline"
                          className="cursor-pointer hover:bg-surface-sidebar font-normal"
                          onClick={() => send(label)}
                        >
                          {label}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {pendingQuestion && (
            <div className="space-y-2 animate-fade-in">
              <div className="flex justify-end">
                <p className="max-w-bubble rounded-btn rounded-br-btn bg-btn-primary-bg text-btn-primary-text px-4 py-2 text-base">
                  {pendingQuestion}
                </p>
              </div>
              <div
                role="status"
                className="flex items-center gap-1 rounded-btn rounded-bl-btn bg-surface-sidebar border border-border px-4 py-3 w-fit"
              >
                <span className="sr-only">Pensando…</span>
                <span className="w-2 h-2 rounded-full bg-text-muted animate-pulse" aria-hidden="true" />
                <span className="w-2 h-2 rounded-full bg-text-muted animate-pulse delay-150" aria-hidden="true" />
                <span className="w-2 h-2 rounded-full bg-text-muted animate-pulse delay-300" aria-hidden="true" />
              </div>
            </div>
          )}

          {failure && !pendingQuestion && !blocked && (
            <div role="alert" className="rounded-btn border border-danger-border bg-danger-subtle p-3 space-y-2">
              <p className="text-base text-text">{failure.message}</p>
              {failure.retry && (
                <Button size="sm" variant="outline" className="min-h-control-touch" onClick={failure.retry}>
                  Reintentar
                </Button>
              )}
            </div>
          )}
        </div>

        {!blocked && (
          <>
          <AiCreditsIndicator refreshKey={exchanges.length} className="px-6 pt-3 border-t border-border shrink-0" />
          <div className="px-6 py-4 border-t border-border shrink-0 flex items-end gap-2">
            <Textarea
              ref={questionRef}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  // Enter que confirma una composición (IME) no envía.
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  e.preventDefault();
                  // Con una consulta en curso, Enter no envía de nuevo.
                  if (asking || inFlight.current) return;
                  handleAsk();
                }
              }}
              rows={2}
              placeholder="Escribe tu pedido…"
              aria-label="Escribe tu pedido…"
              className="resize-none"
            />
            <Button size="sm" onClick={handleAsk} disabled={!question.trim() || asking} aria-label="Enviar">
              <Send size={14} aria-hidden="true" className={asking ? "animate-pulse" : undefined} />
            </Button>
          </div>
          </>
        )}
    </aside>
    <ConfirmationDialog
      open={!!deleteTarget}
      onOpenChange={(o) => !o && setDeleteTarget(null)}
      title="Eliminar conversación"
      description={deleteTarget ? `Se elimina "${deleteTarget.title}" de tu historial. No se puede deshacer.` : ""}
      confirmLabel="Eliminar"
      variant="destructive"
      busy={deletingConversation}
      onConfirm={confirmDeleteConversation}
    />
    </>
  );
}
