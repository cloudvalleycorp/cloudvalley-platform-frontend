import { API_BASE_URL } from "@/lib/apiConfig";

// Cliente de la memoria de la organización y de las conexiones de IA (docs/flows/memoria.md v9, secciones 5 y 6).
// Contrato: backend `docs/despliegue/memoria-web-contrato-y-despliegue.md` (rutas planas, cookie de sesión, sin query en los GET).
// El servidor es la autoridad: la interfaz actúa por `code`, nunca por el texto de `error`. Un fallo se muestra como fallo.

export const BRAIN_COUNT_PENDING_URL = `${API_BASE_URL}/brain-count-pending`;
export const BRAIN_LIST_PENDING_URL = `${API_BASE_URL}/brain-list-pending`;
export const BRAIN_LIST_ENTRIES_URL = `${API_BASE_URL}/brain-list-entries`;
export const BRAIN_CONFIRM_URL = `${API_BASE_URL}/brain-confirm`;
export const BRAIN_DISCARD_URL = `${API_BASE_URL}/brain-discard`;
export const BRAIN_SET_CONFIRM_OPTION_URL = `${API_BASE_URL}/brain-set-confirm-option`;
export const BRAIN_WRITE_ENTRY_URL = `${API_BASE_URL}/brain-write-entry`;
export const BRAIN_REVERT_CONNECTION_URL = `${API_BASE_URL}/brain-revert-connection`;
export const MCP_CONNECTIONS_LIST_URL = `${API_BASE_URL}/mcp-connections-list`;
export const MCP_CONNECTION_REVOKE_URL = `${API_BASE_URL}/mcp-connection-revoke`;
export const MCP_SET_OWNERS_ONLY_URL = `${API_BASE_URL}/mcp-set-owners-only`;

// ---------------------------------------------------------------------------
// Tipos exactos del contrato
// ---------------------------------------------------------------------------

/** Campos que llegan en toda respuesta de `brain-*` salvo count-pending y las lecturas de propuestas. */
type BrainStamp = { brain_version: number; pending: number };

export type CountPending = {
  can_confirm: boolean;
  is_owner: boolean;
  owner_only_confirms: boolean;
  /** `null` si no se pudo leer: se asume que la restricción sigue. */
  has_active_owner: boolean | null;
  recent_session: boolean;
  /** `null` si la persona no puede confirmar. */
  to_confirm: number | null;
};

export type ProposalAction = "create" | "replace" | "archive" | "restore";
export type ProposalDiffSide = { title: string | null; text: string | null };

/** Texto de tercero: titulo, texto, motivo, fragmento_fuente, conexion.cliente y proponente_nombre se muestran SIEMPRE como texto plano. */
export type Proposal = {
  proposal_id: string;
  hash: string;
  action: ProposalAction | string;
  entry_id: string | null;
  type: string;
  title: string | null;
  text: string | null;
  metric_id: string | null;
  date: string | null;
  reason: string | null;
  source_fragment: string | null;
  channel: string;
  origin: string;
  trusted_origin: false;
  proposed_by_you: boolean;
  created_at: string | null;
  expires_at: string | null;
  diff: { before: ProposalDiffSide | null; after: ProposalDiffSide | null } | null;
  /** `false`: la entrada sobre la que trata la propuesta ya no está en uso (caso 5). Ausente en un backend sin este dato. */
  entry_in_use?: boolean;
  connection: { client: string } | null;
  /** `null`: "una persona que ya no está". */
  proposer_name: string | null;
};

export type ListPending = { proposals: Proposal[]; total_proposals: number; truncated: boolean } & BrainStamp;

export type EntryState = "in_use" | "replaced_by" | "archived";

export type MemoryEntry = {
  entry_id: string;
  type: string;
  title: string | null;
  text: string | null;
  metric_id: string | null;
  date: string | null;
  reason: string | null;
  source_fragment: string | null;
  version: number;
  author_no_longer_belongs: boolean;
  state: EntryState | string;
  author_name: string | null;
  confirmed_by_name: string | null;
  /** `persona_nombre`: quien conectó la IA (`null`: ya no está). Opcional: puede faltar en respuestas viejas. */
  connection: { client: string; date: string | null; person_name?: string | null } | null;
  /** Solo llega si la persona puede confirmar; si no, llega `tiene_conexion`. */
  ai_session?: string;
  has_connection?: boolean;
  /** Solo llega a quien puede confirmar: una persona editó esta entrada después de una IA (`origen = persona` con `sesion_ia`). */
  edited_by_person?: boolean;
  /** ISO UTC. Lo envía `brain-list-entries`; si por algún motivo falta, no se muestra "Última actualización" ni se inventa una fecha. */
  updated_at?: string | null;
};

export type ListEntries = {
  entries: MemoryEntry[];
  truncated: boolean;
  /** Conteo de archivadas (máximo 1000). Ausente en un backend sin R-8: no se muestra una cifra inventada. */
  archived?: number;
  archived_truncated?: boolean;
  /** El servidor lo calcula con su propio contexto. Ausente en un backend sin él: se trata como `false`. */
  can_confirm?: boolean;
} & BrainStamp;

export type ConfirmResult = { state: string; action: string; entry_id: string; already_confirmed: boolean } & BrainStamp;
export type DiscardResult = { proposal_id: string; state: "discarded" } & BrainStamp;
export type SetConfirmOptionResult = { owner_only_confirms: boolean; is_owner: boolean; has_active_owner: boolean | null } & BrainStamp;
export type RevertResult = {
  reverted: number;
  discarded: number;
  skipped: number;
  skipped_no_permission: number;
  /** Entradas que una persona editó: no se deshacen en lote (camino B). Opcional por compatibilidad en la ventana de despliegue. */
  skipped_by_person?: number;
  /** Cabezas archivadas cuya versión anterior era de una persona y no pudo volver a quedar en uso. */
  not_reinstated?: number;
  truncated: boolean;
} & BrainStamp;

// Escritura a mano (`brain-write-entry`). El cuerpo lleva SIEMPRE las 8 llaves; las que no aplican van en `null`.
export type WriteAction = "create" | "replace" | "archive" | "restore";
export type WriteBody = {
  action: WriteAction;
  entry_id: string | null;
  type: string | null;
  title: string | null;
  text: string | null;
  reason: string | null;
  /** AAAA-MM-DD de la fecha local del navegador. Solo se usa al crear una decisión: en el resto va `null`. */
  local_date: string | null;
  restore_version: number | null;
};
/** 200: el cambio ya quedó en la memoria. `restaurar_version` solo llega al archivar. */
export type WriteApplied = { state: "applied"; action: WriteAction; entry_id: string | null; proposal_id: null; restore_version?: number } & BrainStamp;
/** 202: queda una propuesta por confirmar. `pendiente_por`: `interruptor` (Solo el dueño confirma) o `nivel` (tipo o entrada de otra persona). */
export type WritePending = {
  state: "pending";
  action: WriteAction;
  entry_id: string | null;
  proposal_id: string;
  expires_at: string | null;
  pending_by: "switch" | "level";
} & BrainStamp;
export type WriteResult = WriteApplied | WritePending;

/** Fecha local del navegador como AAAA-MM-DD (no la UTC: el servidor acepta hasta un día de diferencia con la suya). */
export function localDateIso(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Arma el cuerpo con las 8 llaves exactas. `fecha_local` solo va al crear una decisión. */
export function buildWriteBody(input: Partial<WriteBody> & { action: WriteAction }, now: Date = new Date()): WriteBody {
  const body: WriteBody = {
    action: input.action,
    entry_id: input.entry_id ?? null,
    type: input.type ?? null,
    title: input.title ?? null,
    text: input.text ?? null,
    reason: input.reason ?? null,
    local_date: null,
    restore_version: input.restore_version ?? null,
  };
  if (body.action === "create" && body.type === "decision") body.local_date = localDateIso(now);
  return body;
}

export type McpConnection = {
  id: string;
  /** Vacío si la IA no declaró nombre. */
  client: string;
  state: "active";
  created: string | null;
  expires: string | null;
  last_used: string | null;
  scope: string;
};

/** Vista pública de un cliente de IA habilitado: `pasos` son de 1 a 3 líneas de texto plano (hasta 160 caracteres); `url_abrir` es https y está en el dominio del cliente. */
export type McpPublicClient = { name: string; open_url: string; steps: string[] };

export type McpConnectionsList = {
  connections: McpConnection[];
  /** startup: Premium vigente; fondo: siempre true. `null` si no se pudo leer. */
  entitlement: boolean | null;
  org_enabled: boolean | null;
  switch: boolean | null;
  /** Clientes de IA habilitados (backend `mcp_oauth_clients.list_enabled_clients`, verificado en código). Texto del admin de CloudValley, no de un tercero, pero se muestra como texto plano. */
  clients?: McpPublicClient[] | null;
  /** URL a pegar en Claude. Puede faltar o ser `null` (sin plan el servidor dejará de enviarla): nunca se inventa. */
  direction?: string | null;
  /** Valor efectivo de la regla de dueños. `null` si no se pudo leer. */
  owners_only: boolean | null;
  has_active_owner: boolean | null;
};

export type SetOwnersOnlyResult = { owners_only: boolean };
export type RevokeResult = { revoked: true };

// ---------------------------------------------------------------------------
// Errores: de status y `code` al estado de la sección 5
// ---------------------------------------------------------------------------

/** Qué hace la interfaz. Se actúa por `code`; un `code` desconocido es `temporarily_unavailable`. */
export type MemoryErrorKind =
  | "login" // 401 not_authenticated, session_inactive o 401 sin code (mcp-connections-list): llevar a /login?next=
  | "reauth_required" // 401: pedir volver a entrar
  | "confirm_not_allowed"
  | "high_level_required"
  | "not_allowed" // 403: admin, sin organización o miembro intentando lo del dueño
  | "role_not_allowed" // 403 en la lista de conexiones: ninguna conexión cuenta como propia
  | "terms_acceptance_required" // lo resuelve LegalGate
  | "plan_read_only" // lo resuelve App.tsx
  | "programming" // request_not_allowed, web_confirmation_required, invalid_request, method_not_allowed
  | "not_found" // 404 not_found: recargar
  | "connection_not_available" // 404 al revocar
  | "route_missing" // 404 sin code: ruta inexistente en el gateway (se trata como memoria en pausa; al revocar, como 503)
  | "hash_mismatch"
  | "not_pending"
  | "stale"
  | "topic_conflict"
  | "proposer_left"
  | "proposal_tampered"
  | "entries_limit"
  | "chars_limit"
  | "invalid_content" // 400 de la escritura a mano: lleva `reason` y `campo` (lista blanca)
  | "topic_exists" // 409: ya hay otra entrada con ese título
  | "not_in_use" // 409: la entrada ya no está en uso
  | "no_changes" // 409
  | "restore_window_closed" // 409: pasó la ventana de Deshacer
  | "write_limit" // 429: cuota de escritura por persona y hora (también puede llegar en Deshacer por conexión)
  | "pending_limit" // 429: tope de propuestas pendientes
  | "proposal_expired"
  | "read_limit"
  | "revert_rate_limit" // 429 de deshacer: el servidor usa el mismo code `read_limit`, se distingue por endpoint
  | "rate_limited" // 429 de mcp-set-owners-only (no figura en la tabla de la sección 5)
  | "brain_disabled" // 503 brain_disabled o config_invalid: ocultar el bloque
  | "temporarily_unavailable"; // 503 check_failed y temporarily_unavailable, red caída y cualquier code desconocido

const CONFLICT_CODES = [
  "hash_mismatch",
  "not_pending",
  "stale",
  "topic_conflict",
  "proposer_left",
  "proposal_tampered",
  "entries_limit",
  "chars_limit",
  "topic_exists",
  "not_in_use",
  "no_changes",
  "restore_window_closed",
] as const;

/** Lista blanca de `reason` y `campo` de un 400 `invalid_content` (espejo de `brain_web.CONTENT_REASONS` y `CONTENT_FIELDS`). Cualquier otro valor se descarta. */
export const CONTENT_REASONS = ["email", "url", "system_marker", "instruction", "tool_reference", "imperative", "secret", "formula", "control_chars", "empty", "too_long", "invalid_field", "invalid_type"] as const;
export const CONTENT_FIELDS = ["title", "text", "reason", "source_fragment", "type", "metric_id", "date"] as const;
export type ContentReason = (typeof CONTENT_REASONS)[number];
export type ContentField = (typeof CONTENT_FIELDS)[number];
const PROGRAMMING_CODES = ["request_not_allowed", "web_confirmation_required", "invalid_request", "method_not_allowed"];

/** Endpoint que falló: decide la lectura de unos pocos códigos que el servidor comparte. */
export type MemoryEndpoint = "brain" | "revert" | "connections-list" | "revoke" | "owners-only" | "write";

export class MemoryApiError extends Error {
  status: number;
  code: string | null;
  kind: MemoryErrorKind;
  /** Solo en `invalid_content`: qué filtro saltó y en qué campo. Siempre de la lista blanca; nunca texto del servidor. */
  reason: ContentReason | null;
  field: ContentField | null;
  constructor(status: number, code: string | null, kind: MemoryErrorKind, detail?: { reason?: string | null; field?: string | null }) {
    super(`HTTP ${status}${code ? ` ${code}` : ""}`);
    this.name = "MemoryApiError";
    this.status = status;
    this.code = code;
    this.kind = kind;
    this.reason = (CONTENT_REASONS as readonly string[]).includes(detail?.reason ?? "") ? (detail!.reason as ContentReason) : null;
    this.field = (CONTENT_FIELDS as readonly string[]).includes(detail?.field ?? "") ? (detail!.field as ContentField) : null;
  }
}

export function classifyMemoryError(status: number, code: string | null, endpoint: MemoryEndpoint = "brain"): MemoryErrorKind {
  if (status === 401) {
    if (code === "reauth_required") return "reauth_required";
    return "login"; // not_authenticated, session_inactive y el 401 sin code de mcp-connections-list
  }
  if (status === 403) {
    if (code === "confirm_not_allowed") return "confirm_not_allowed";
    if (code === "high_level_required") return "high_level_required";
    if (code === "not_allowed") return "not_allowed";
    if (code === "role_not_allowed") return "role_not_allowed";
    if (code === "terms_acceptance_required") return "terms_acceptance_required";
    if (code === "plan_read_only") return "plan_read_only";
    if (code && PROGRAMMING_CODES.includes(code)) return "programming";
    return "temporarily_unavailable";
  }
  if (status === 400 && code === "invalid_content") return "invalid_content";
  if (status === 400 || status === 405) return code && PROGRAMMING_CODES.includes(code) ? "programming" : "temporarily_unavailable";
  if (status === 404) {
    if (code === "not_found") return "not_found";
    if (code === "connection_not_available") return "connection_not_available";
    if (code === null) return endpoint === "revoke" ? "temporarily_unavailable" : "route_missing";
    return "temporarily_unavailable";
  }
  if (status === 409) return (CONFLICT_CODES as readonly string[]).includes(code ?? "") ? (code as MemoryErrorKind) : "temporarily_unavailable";
  if (status === 410) return code === "proposal_expired" ? "proposal_expired" : "temporarily_unavailable";
  if (status === 429) {
    if (code === "write_limit") return "write_limit"; // en cualquier endpoint: también puede llegar en Deshacer por conexión
    if (code === "pending_limit") return "pending_limit";
    if (code === "read_limit") return endpoint === "revert" ? "revert_rate_limit" : "read_limit";
    if (code === "rate_limited") return "rate_limited";
    return "temporarily_unavailable";
  }
  if (status === 503 && (code === "brain_disabled" || code === "config_invalid")) return "brain_disabled";
  return "temporarily_unavailable";
}

/** Error de red o de parseo: no hay estado del servidor, así que nada se da por hecho. */
export function isNetworkFailure(err: unknown): boolean {
  return !(err instanceof MemoryApiError);
}

/** Tipo del error de un hook: el del servidor, o cualquier otro (red) que se trata como `temporarily_unavailable`. */
export function memoryErrorKind(err: unknown): MemoryErrorKind {
  return err instanceof MemoryApiError ? err.kind : "temporarily_unavailable";
}

/** El 403 recarga el estado antes de mostrar el texto (vacío 7): estos tipos piden volver a leer `brain-count-pending`. */
export function shouldReloadState(kind: MemoryErrorKind): boolean {
  return kind === "confirm_not_allowed" || kind === "not_allowed" || kind === "high_level_required";
}

/** Los reintentos automáticos solo sirven para fallos transitorios. */
export function retryMemoryRead(failureCount: number, err: unknown): boolean {
  return memoryErrorKind(err) === "temporarily_unavailable" && failureCount < 1;
}

/**
 * Destino de login que conserva la pantalla (`?next=` validado como ruta interna).
 * `reauth: true` (solo la reautenticación de Memoria, con sesión vieja) agrega `reauth=1` y quita la consulta del `next`:
 * el servidor descarta cualquier `next` con `?`, `=` o `&`.
 */
export function loginUrlFor(next: string, opts?: { reauth?: boolean }): string {
  if (!opts?.reauth) return `/login?next=${encodeURIComponent(next)}`;
  const plain = next.split(/[?#]/, 1)[0] || "/settings/memoria";
  return `/login?reauth=1&next=${encodeURIComponent(plain)}`;
}

// ---------------------------------------------------------------------------
// Llamadas
// ---------------------------------------------------------------------------

async function request<T>(url: string, init: RequestInit, endpoint: MemoryEndpoint): Promise<T> {
  const res = await fetch(url, { credentials: "include", ...init });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const code = typeof (data as { code?: unknown } | null)?.code === "string" ? ((data as { code: string }).code) : null;
    const detail = data as { reason?: unknown; field?: unknown } | null;
    throw new MemoryApiError(res.status, code, classifyMemoryError(res.status, code, endpoint), {
      reason: typeof detail?.reason === "string" ? detail.reason : null,
      field: typeof detail?.field === "string" ? detail.field : null,
    });
  }
  // Un 200 sin cuerpo JSON no es una confirmación del servidor.
  if (data === null || typeof data !== "object") throw new MemoryApiError(res.status, null, "temporarily_unavailable");
  return data as T;
}

// Los GET no admiten ningún parámetro de query (el servidor responde 403 request_not_allowed): la URL va tal cual.
const get = <T>(url: string, endpoint: MemoryEndpoint = "brain", signal?: AbortSignal) => request<T>(url, { signal }, endpoint);
const post = <T>(url: string, body: Record<string, unknown>, endpoint: MemoryEndpoint = "brain") =>
  request<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, endpoint);

export const fetchCountPending = (signal?: AbortSignal) => get<CountPending>(BRAIN_COUNT_PENDING_URL, "brain", signal);
export const fetchListPending = (signal?: AbortSignal) => get<ListPending>(BRAIN_LIST_PENDING_URL, "brain", signal);
export const fetchListEntries = (signal?: AbortSignal) => get<ListEntries>(BRAIN_LIST_ENTRIES_URL, "brain", signal);
export const fetchConnections = (signal?: AbortSignal) => get<McpConnectionsList>(MCP_CONNECTIONS_LIST_URL, "connections-list", signal);

/** `hash` se envía tal cual llegó en la propuesta. */
export const confirmProposal = (proposal_id: string, hash: string) => post<ConfirmResult>(BRAIN_CONFIRM_URL, { proposal_id, hash });
export const discardProposal = (proposal_id: string) => post<DiscardResult>(BRAIN_DISCARD_URL, { proposal_id });
/** `valor` es estrictamente booleano: true = solo el dueño confirma. */
export const setConfirmOption = (value: boolean) => post<SetConfirmOptionResult>(BRAIN_SET_CONFIRM_OPTION_URL, { value }, "brain");
/** 200 = aplicada, 202 = pendiente (se distingue por `estado`). El cuerpo se arma con `buildWriteBody`. */
export const writeEntry = (body: WriteBody) => post<WriteResult>(BRAIN_WRITE_ENTRY_URL, body, "write");
export const revertConnection = (ai_session: string) => post<RevertResult>(BRAIN_REVERT_CONNECTION_URL, { ai_session }, "revert");
export const revokeConnection = (connection_id: string) => post<RevokeResult>(MCP_CONNECTION_REVOKE_URL, { connection_id }, "revoke");
/** `valor` true = solo los dueños conectan una IA. */
export const setOwnersOnly = (value: boolean) => post<SetOwnersOnlyResult>(MCP_SET_OWNERS_ONLY_URL, { value }, "owners-only");
