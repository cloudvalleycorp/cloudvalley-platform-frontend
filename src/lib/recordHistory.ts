import { redirectToLogin } from "@/lib/navigation";
// Historial de cambios de un valor cargado y deshacer del último cambio.
// Contrato del backend (list-record-history / undo-record-change):
// - GET list-record-history?company_id&record_id: cualquier miembro de la empresa o admin (el investor recibe 403).
//   Devuelve { history: [...] } del más nuevo al más viejo, máximo 50.
// - POST undo-record-change { company_id, audit_id, reason? }: solo dueño o admin; deshace la ÚLTIMA auditoría del valor.
//   Errores { error, message }: 403, 404, 409 con error = not_latest | changed_since | already_exists | not_undoable.
import { API_BASE_URL } from "@/lib/apiConfig";

export const LIST_RECORD_HISTORY_URL = `${API_BASE_URL}/list-record-history`;
export const UNDO_RECORD_CHANGE_URL = `${API_BASE_URL}/undo-record-change`;

export type HistoryEntry = {
  audit_id: string;
  // "unknown" = una acción que este cliente no conoce: se muestra neutra y no se puede deshacer.
  action: "update" | "delete" | "undo" | "unknown";
  at: string;
  by_user_id: string | null;
  // Nombre que resuelve el servidor ("Persona eliminada" si la cuenta se borró). Opcional: un servidor viejo no lo manda.
  by_name?: string | null;
  reason: string | null;
  previous_value: number | null;
  new_value: number | null;
  undone_audit_id?: string | null;
};

export class RecordHistoryError extends Error {
  status: number | null;
  code?: string;
  constructor(message: string, status: number | null, code?: string) {
    super(message);
    this.name = "RecordHistoryError";
    this.status = status;
    this.code = code;
  }
}

export const CHANGED_SINCE_MESSAGE = "Este valor cambió después. Recarga para ver el estado actual.";
const NETWORK_MESSAGE = "No pudimos conectar con CloudValley. Revisa tu conexión y prueba de nuevo.";

async function readBody(res: Response): Promise<{ error?: string; message?: string; [k: string]: unknown }> {
  try {
    const body = await res.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, credentials: "include" });
  } catch {
    throw new RecordHistoryError(NETWORK_MESSAGE, null);
  }
}

function toNumberOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Nombre de autor que manda el servidor: texto no vacío y nunca con aspecto de correo (se usa como nombre, jamás un correo). */
export function authorName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  return name && !name.includes("@") ? name : null;
}

/** Solo agrega los campos de nombre que el servidor mandó (contrato aditivo: sin ellos la forma del dato no cambia). */
export function authorNames(m: { submitted_by_name?: unknown; edited_by_name?: unknown } | null | undefined) {
  const submitted = authorName(m?.submitted_by_name);
  const edited = authorName(m?.edited_by_name);
  return { ...(submitted ? { submitted_by_name: submitted } : {}), ...(edited ? { edited_by_name: edited } : {}) };
}

function toEntry(raw: Record<string, unknown>): HistoryEntry {
  const action = raw.action === "update" || raw.action === "delete" || raw.action === "undo" ? raw.action : "unknown";
  return {
    audit_id: String(raw.audit_id ?? ""),
    action,
    at: typeof raw.at === "string" ? raw.at : "",
    by_user_id: typeof raw.by_user_id === "string" && raw.by_user_id ? raw.by_user_id : null,
    ...(authorName(raw.by_name) ? { by_name: authorName(raw.by_name) } : {}),
    reason: typeof raw.reason === "string" && raw.reason ? raw.reason : null,
    previous_value: toNumberOrNull(raw.previous_value),
    new_value: toNumberOrNull(raw.new_value),
    undone_audit_id: typeof raw.undone_audit_id === "string" ? raw.undone_audit_id : null,
  };
}

export async function getRecordHistory(companyId: string, recordId: string): Promise<HistoryEntry[]> {
  const res = await send(
    `${LIST_RECORD_HISTORY_URL}?company_id=${encodeURIComponent(companyId)}&record_id=${encodeURIComponent(recordId)}`,
    {},
  );
  if (res.status === 401) {
    redirectToLogin();
    throw new RecordHistoryError("Tu sesión terminó. Inicia sesión de nuevo.", 401);
  }
  if (res.status === 403) throw new RecordHistoryError("No tienes permiso para ver el historial de este valor.", 403);
  if (!res.ok) throw new RecordHistoryError("No pudimos cargar el historial. Prueba de nuevo en un momento.", res.status);
  const body = await readBody(res);
  const list = Array.isArray(body.history) ? (body.history as Record<string, unknown>[]) : [];
  return list.map(toEntry);
}

export async function undoRecordChange(companyId: string, auditId: string, reason?: string): Promise<void> {
  const res = await send(UNDO_RECORD_CHANGE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: companyId, audit_id: auditId, ...(reason ? { reason } : {}) }),
  });
  if (res.status === 401) {
    redirectToLogin();
    throw new RecordHistoryError("Tu sesión terminó. Inicia sesión de nuevo.", 401);
  }
  if (res.ok) return;
  const body = await readBody(res);
  const serverMessage = typeof body.message === "string" && body.message ? body.message : null;
  const code = typeof body.error === "string" ? body.error : undefined;
  if (res.status === 403) {
    throw new RecordHistoryError(serverMessage ?? "Solo el dueño de la startup puede deshacer un cambio.", 403, code);
  }
  if (res.status === 404) {
    throw new RecordHistoryError(serverMessage ?? "No encontramos ese cambio. Recarga el historial.", 404, code);
  }
  if (res.status === 409) {
    // Siempre se avisa que hay que recargar; si el servidor explica el motivo, se suma.
    throw new RecordHistoryError(serverMessage ? `${serverMessage} ${CHANGED_SINCE_MESSAGE}` : CHANGED_SINCE_MESSAGE, 409, code);
  }
  throw new RecordHistoryError(serverMessage ?? "No pudimos deshacer el cambio. Prueba de nuevo.", res.status, code);
}

/** Fecha en el huso de la startup (o el del navegador si no está configurado o no es válido). */
export function formatWhen(iso: string, timezone: string | null, withTime = false): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const opts: Intl.DateTimeFormatOptions = withTime ? { dateStyle: "long", timeStyle: "short" } : { dateStyle: "long" };
  try {
    return new Intl.DateTimeFormat("es-AR", { ...opts, ...(timezone ? { timeZone: timezone } : {}) }).format(d);
  } catch {
    return new Intl.DateTimeFormat("es-AR", opts).format(d);
  }
}
