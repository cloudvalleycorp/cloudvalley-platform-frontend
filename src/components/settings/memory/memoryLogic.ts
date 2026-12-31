import { safeOrNull } from "@/lib/memoryFormat";
import { MemoryApiError, type MemoryErrorKind, type MemoryEntry, type RevertResult } from "@/lib/memory";
import { memoryText, type Entity, type AskContext } from "@/lib/memoryText";

// Reglas de presentación de las tarjetas y del diálogo de Deshacer (flujo Memoria, secciones 3.3 y 4.5).

/** Errores que dejan la propuesta sin posibilidad de confirmarla: Confirmar sale y queda Descartar. `hash_mismatch` se revisa y se puede volver a confirmar. */
export const BLOCKING: readonly MemoryErrorKind[] = ["not_pending", "stale", "topic_conflict", "proposer_left", "proposal_tampered", "entries_limit", "chars_limit", "high_level_required", "topic_exists"];

export function proposalErrorText(kind: MemoryErrorKind, ctx: AskContext, fromPerson = false): string {
  switch (kind) {
    case "hash_mismatch":
      return memoryText.hash_mismatch;
    case "not_pending":
      return memoryText.not_pending;
    case "stale":
      return fromPerson ? memoryText.stale_person : memoryText.stale(ctx);
    case "topic_conflict":
      return memoryText.topic_conflict(ctx);
    case "proposer_left":
      return memoryText.proposer_left(ctx);
    case "proposal_tampered":
      return memoryText.proposal_tampered(ctx);
    case "entries_limit":
      return memoryText.entries_limit(ctx);
    case "chars_limit":
      return memoryText.chars_limit(ctx);
    case "high_level_required":
      return memoryText.high_level_required(ctx.entity);
    case "topic_exists":
      return memoryText.proposal_topic_exists_confirm("quien la propuso");
    default:
      return memoryText.generic_action_error;
  }
}

/**
 * Estado de Deshacer lo de una conexión de IA a partir de la lista en uso: cuántas entradas se deshacen, cuáles editó una persona
 * y si todo lo de la conexión lo editó una persona (`allEdited`: no hay nada destructivo que pedir, así que no se exige reingreso).
 */
export function connectionRevertState(entries: MemoryEntry[], session: string | null | undefined, truncated: boolean) {
  const mine = entries.filter((x) => x.state === "in_use" && !!session && x.ai_session === session);
  const edited = mine.filter((x) => x.edited_by_person === true);
  const count = mine.length - edited.length;
  return { count, edited, allEdited: count === 0 && !truncated && edited.length > 0 };
}

/**
 * Quien conectó la IA de una conexión: SOLO de `conexion.persona_nombre` (la conexión puede venir en cualquier entrada de la misma IA).
 * `autor_nombre` es quien anotó o editó la versión vigente y nunca se usa aquí. Sin persona devuelve `null`: los textos dicen "esta IA".
 */
export function connectionName(entries: MemoryEntry[], session: string | null | undefined): string | null {
  if (!session) return null;
  const c = entries.find((x) => x.ai_session === session && x.connection)?.connection;
  return safeOrNull(c?.person_name);
}

/** Mensaje del toast según lo que respondió el servidor (sección 4.5 y A6). Los contadores agregados van sin lista por fila. */
export function revertToastText(r: RevertResult, entity: Entity, disconnected: boolean, withOmitted = true): string {
  const byPerson = r.skipped_by_person ?? 0;
  const notReinstated = r.not_reinstated ?? 0;
  let msg =
    r.skipped > 0
      ? memoryText.revert_partial(r.reverted, r.skipped, r.skipped_no_permission, entity, r.discarded)
      : r.reverted === 0 && r.discarded === 0 && byPerson === 0 && notReinstated === 0
        ? memoryText.revert_nothing
        : r.reverted === 0 && r.discarded === 0
          ? ""
          : memoryText.revert_done(r.reverted, r.discarded);
  if (notReinstated > 0) msg = `${msg} ${memoryText.revert_no_reinstated(notReinstated)}`;
  if (byPerson > 0 && withOmitted) msg = `${msg} ${memoryText.revert_omitted_by_person(byPerson)}`;
  if (r.truncated) msg = `${msg} ${memoryText.revert_truncated}`;
  msg = msg.trim();
  return disconnected ? `${memoryText.disconnected_prefix} ${msg}` : msg;
}

/** Qué hace la pantalla ante el error de una escritura a mano (`brain-write-entry`). Se actúa por `code`; el `message` del servidor no se muestra. */
export type WriteFailure =
  | { type: "login" }
  | { type: "reauth" }
  | { type: "field"; field: "title" | "text"; text: string }
  | { type: "form"; text: string }
  | { type: "topic_exists" }
  | { type: "reload"; text: string };

type WriteCtx = { action: "create" | "replace" | "archive" | "restore"; entity: Entity };

export function writeFailure(err: unknown, { action, entity }: WriteCtx): WriteFailure {
  const kind = err instanceof MemoryApiError ? err.kind : "temporarily_unavailable";
  const draft = action === "create" || action === "replace";
  switch (kind) {
    case "login":
      return { type: "login" };
    case "reauth_required":
      return { type: "reauth" };
    case "invalid_content": {
      const field = err instanceof MemoryApiError ? err.field : null;
      const text = memoryText.content_rejected(err instanceof MemoryApiError ? err.reason : null, field);
      return field === "title" || field === "text" ? { type: "field", field, text } : { type: "form", text };
    }
    case "topic_exists":
      return { type: "topic_exists" };
    case "not_in_use":
    case "stale":
      return { type: "reload", text: draft ? memoryText.write_gone_while_editing : memoryText.archive_gone };
    case "no_changes":
      return { type: "form", text: memoryText.write_no_changes };
    case "write_limit":
      return { type: "form", text: draft ? memoryText.write_limit_draft : memoryText.write_limit_plain };
    case "pending_limit":
      return { type: "form", text: memoryText.write_pending_limit };
    case "entries_limit":
      return { type: "form", text: memoryText.write_entries_limit(entity) };
    case "chars_limit":
      return { type: "form", text: memoryText.write_chars_limit(entity) };
    case "not_allowed":
    case "confirm_not_allowed":
    case "high_level_required":
      return { type: "form", text: memoryText.write_not_allowed(entity) };
    case "not_found":
      return { type: "reload", text: memoryText.archive_gone };
    default:
      return { type: "form", text: memoryText.write_error_generic };
  }
}

/** Error de Deshacer un archivado (toast): `ventana cerrada`, memoria llena, contenido que ya no cumple, título ocupado. */
export function undoFailureText(err: unknown): string {
  const kind = err instanceof MemoryApiError ? err.kind : "temporarily_unavailable";
  switch (kind) {
    case "reauth_required":
      return memoryText.archive_undo_reauth;
    case "restore_window_closed":
    case "not_found":
    case "not_in_use":
      return memoryText.archive_undo_window_closed;
    case "entries_limit":
      return memoryText.archive_undo_entries_limit;
    case "chars_limit":
    case "invalid_content":
      return memoryText.archive_undo_invalid;
    case "topic_exists":
      return memoryText.archive_undo_topic_exists;
    case "write_limit":
      return memoryText.write_limit_plain;
    default:
      return memoryText.write_retry_error;
  }
}

/** Por qué Claude no funciona hoy. Una sola causa, la primera que se cumple. `plan_unknown`: la lectura del plan falló (startup). `null`: nada indica una pausa. */
export type PauseCause = "global" | "org" | "plan" | "plan_unknown" | "owners" | null;

export function pauseCause(
  d: { switch: boolean | null; org_enabled: boolean | null; entitlement: boolean | null; owners_only: boolean | null },
  role: string | null | undefined,
  isOwner: boolean,
): PauseCause {
  if (d.switch === false) return "global";
  if (d.org_enabled === false) return "org";
  // El fondo no tiene plan (D178): el plan solo se evalúa para la startup.
  if (role === "user" && d.entitlement !== true) return d.entitlement === false ? "plan" : "plan_unknown";
  if (d.owners_only === true && !isOwner) return "owners";
  return null;
}

/** Clave de agrupación: mismo nombre sin importar mayúsculas, espacios repetidos ni formas Unicode equivalentes. */
export const clientKey = (name: string): string => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** Un cliente listo para dibujar: nombre legible y algo que hacer (pasos o destino https). */
export type ClientView = { name: string; steps: string[]; url: string | null };

/** Varios registros del mismo cliente (nombre sin espacios sobrantes y en minúsculas) se dibujan como uno. */
export type ClientGroup = { name: string; url: string | null; steps: string[]; otherWays: string[][] };

/**
 * Agrupa por nombre normalizado. Principal del grupo: el cliente con `url`; ante varios, el que lleva parámetros en la dirección
 * (más específico) y si empatan, el primero. Los pasos de los otros registros no se descartan: van en `otherWays` (salvo que repitan los mismos pasos).
 */
export function groupClients(views: ClientView[]): ClientGroup[] {
  const order: string[] = [];
  const byKey = new Map<string, ClientView[]>();
  for (const v of views) {
    const key = clientKey(v.name);
    if (!byKey.has(key)) {
      byKey.set(key, []);
      order.push(key);
    }
    byKey.get(key)!.push(v);
  }
  return order.map((key) => {
    const items = byKey.get(key)!;
    const withUrl = items.filter((c) => c.url);
    const hasParams = (c: ClientView) => {
      try {
        return new URL(c.url as string).search.length > 1;
      } catch {
        return false;
      }
    };
    const main = withUrl.find(hasParams) ?? withUrl[0] ?? items[0];
    const seen = new Set<string>([main.steps.join("\n")]);
    const otherWays: string[][] = [];
    for (const c of items) {
      const sig = c.steps.join("\n");
      if (c === main || c.steps.length === 0 || seen.has(sig)) continue;
      seen.add(sig);
      otherWays.push(c.steps);
    }
    return { name: main.name, url: main.url, steps: main.steps, otherWays };
  });
}

/**
 * Los pasos del servidor pueden cerrar con una frase de prueba ("Para probar, pregúntale: ..."), con un ejemplo que no sirve a todos los roles.
 * La pantalla pone la suya desde el catálogo y aquí se quita solo en la vista. Deuda de datos: corregir los pasos guardados.
 */
export function stripTestExample(step: string): string {
  return step.replace(/\s*Para probar,.*$/is, "").trim();
}
