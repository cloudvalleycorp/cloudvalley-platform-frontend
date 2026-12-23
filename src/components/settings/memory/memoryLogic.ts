import { safeOrNull } from "@/lib/memoriaFormat";
import { MemoriaApiError, type MemoriaErrorKind, type MemoryEntry, type RevertResult } from "@/lib/memoria";
import { memoriaText, type Entidad, type PideContext } from "@/lib/memoriaText";

// Reglas de presentación de las tarjetas y del diálogo de Deshacer (flujo Memoria, secciones 3.3 y 4.5).

/** Errores que dejan la propuesta sin posibilidad de confirmarla: Confirmar sale y queda Descartar. `hash_mismatch` se revisa y se puede volver a confirmar. */
export const BLOCKING: readonly MemoriaErrorKind[] = ["not_pending", "stale", "topic_conflict", "proposer_left", "proposal_tampered", "entries_limit", "chars_limit", "high_level_required", "topic_exists"];

export function proposalErrorText(kind: MemoriaErrorKind, ctx: PideContext, fromPerson = false): string {
  switch (kind) {
    case "hash_mismatch":
      return memoriaText.hash_mismatch;
    case "not_pending":
      return memoriaText.not_pending;
    case "stale":
      return fromPerson ? memoriaText.stale_person : memoriaText.stale(ctx);
    case "topic_conflict":
      return memoriaText.topic_conflict(ctx);
    case "proposer_left":
      return memoriaText.proposer_left(ctx);
    case "proposal_tampered":
      return memoriaText.proposal_tampered(ctx);
    case "entries_limit":
      return memoriaText.entries_limit(ctx);
    case "chars_limit":
      return memoriaText.chars_limit(ctx);
    case "high_level_required":
      return memoriaText.high_level_required(ctx.entidad);
    case "topic_exists":
      return memoriaText.proposal_topic_exists_confirm("quien la propuso");
    default:
      return memoriaText.generic_action_error;
  }
}

/**
 * Estado de Deshacer lo de una conexión de IA a partir de la lista en uso: cuántas entradas se deshacen, cuáles editó una persona
 * y si todo lo de la conexión lo editó una persona (`allEdited`: no hay nada destructivo que pedir, así que no se exige reingreso).
 */
export function connectionRevertState(entries: MemoryEntry[], sesion: string | null | undefined, truncated: boolean) {
  const mine = entries.filter((x) => x.estado === "en_uso" && !!sesion && x.sesion_ia === sesion);
  const edited = mine.filter((x) => x.editada_por_persona === true);
  const count = mine.length - edited.length;
  return { count, edited, allEdited: count === 0 && !truncated && edited.length > 0 };
}

/**
 * Quien conectó la IA de una conexión: SOLO de `conexion.persona_nombre` (la conexión puede venir en cualquier entrada de la misma IA).
 * `autor_nombre` es quien anotó o editó la versión vigente y nunca se usa aquí. Sin persona devuelve `null`: los textos dicen "esta IA".
 */
export function nombreConexion(entries: MemoryEntry[], sesion: string | null | undefined): string | null {
  if (!sesion) return null;
  const c = entries.find((x) => x.sesion_ia === sesion && x.conexion)?.conexion;
  return safeOrNull(c?.persona_nombre);
}

/** Mensaje del toast según lo que respondió el servidor (sección 4.5 y A6). Los contadores agregados van sin lista por fila. */
export function revertToastText(r: RevertResult, entidad: Entidad, disconnected: boolean, withOmitted = true): string {
  const porPersona = r.omitidas_por_persona ?? 0;
  const noReinstaladas = r.no_reinstaladas ?? 0;
  let msg =
    r.omitidas > 0
      ? memoriaText.revert_partial(r.revertidas, r.omitidas, r.omitidas_sin_permiso, entidad, r.descartadas)
      : r.revertidas === 0 && r.descartadas === 0 && porPersona === 0 && noReinstaladas === 0
        ? memoriaText.revert_nothing
        : r.revertidas === 0 && r.descartadas === 0
          ? ""
          : memoriaText.revert_done(r.revertidas, r.descartadas);
  if (noReinstaladas > 0) msg = `${msg} ${memoriaText.revert_no_reinstated(noReinstaladas)}`;
  if (porPersona > 0 && withOmitted) msg = `${msg} ${memoriaText.revert_omitted_by_person(porPersona)}`;
  if (r.truncado) msg = `${msg} ${memoriaText.revert_truncated}`;
  msg = msg.trim();
  return disconnected ? `${memoriaText.disconnected_prefix} ${msg}` : msg;
}

/** Qué hace la pantalla ante el error de una escritura a mano (`brain-write-entry`). Se actúa por `code`; el `message` del servidor no se muestra. */
export type WriteFailure =
  | { type: "login" }
  | { type: "reauth" }
  | { type: "field"; campo: "titulo" | "texto"; text: string }
  | { type: "form"; text: string }
  | { type: "topic_exists" }
  | { type: "reload"; text: string };

type WriteCtx = { accion: "crear" | "reemplazar" | "archivar" | "restaurar"; entidad: Entidad };

export function writeFailure(err: unknown, { accion, entidad }: WriteCtx): WriteFailure {
  const kind = err instanceof MemoriaApiError ? err.kind : "temporarily_unavailable";
  const draft = accion === "crear" || accion === "reemplazar";
  switch (kind) {
    case "login":
      return { type: "login" };
    case "reauth_required":
      return { type: "reauth" };
    case "invalid_content": {
      const campo = err instanceof MemoriaApiError ? err.campo : null;
      const text = memoriaText.content_rejected(err instanceof MemoriaApiError ? err.reason : null, campo);
      return campo === "titulo" || campo === "texto" ? { type: "field", campo, text } : { type: "form", text };
    }
    case "topic_exists":
      return { type: "topic_exists" };
    case "not_in_use":
    case "stale":
      return { type: "reload", text: draft ? memoriaText.write_gone_while_editing : memoriaText.archive_gone };
    case "sin_cambios":
      return { type: "form", text: memoriaText.write_no_changes };
    case "write_limit":
      return { type: "form", text: draft ? memoriaText.write_limit_draft : memoriaText.write_limit_plain };
    case "pending_limit":
      return { type: "form", text: memoriaText.write_pending_limit };
    case "entries_limit":
      return { type: "form", text: memoriaText.write_entries_limit(entidad) };
    case "chars_limit":
      return { type: "form", text: memoriaText.write_chars_limit(entidad) };
    case "not_allowed":
    case "confirm_not_allowed":
    case "high_level_required":
      return { type: "form", text: memoriaText.write_not_allowed(entidad) };
    case "not_found":
      return { type: "reload", text: memoriaText.archive_gone };
    default:
      return { type: "form", text: memoriaText.write_error_generic };
  }
}

/** Error de Deshacer un archivado (toast): `ventana cerrada`, memoria llena, contenido que ya no cumple, título ocupado. */
export function undoFailureText(err: unknown): string {
  const kind = err instanceof MemoriaApiError ? err.kind : "temporarily_unavailable";
  switch (kind) {
    case "reauth_required":
      return memoriaText.archive_undo_reauth;
    case "restore_window_closed":
    case "not_found":
    case "not_in_use":
      return memoriaText.archive_undo_window_closed;
    case "entries_limit":
      return memoriaText.archive_undo_entries_limit;
    case "chars_limit":
    case "invalid_content":
      return memoriaText.archive_undo_invalid;
    case "topic_exists":
      return memoriaText.archive_undo_topic_exists;
    case "write_limit":
      return memoriaText.write_limit_plain;
    default:
      return memoriaText.write_retry_error;
  }
}

/** Por qué una conexión de IA no funciona hoy. Una sola causa, la primera que se cumple. `null`: nada indica una pausa. */
export type PauseCause = "global" | "org" | "plan" | "owners" | null;

export function pauseCause(
  d: { interruptor: boolean | null; org_habilitada: boolean | null; derecho: boolean | null; solo_duenos: boolean | null },
  role: string | null | undefined,
  isOwner: boolean,
): PauseCause {
  if (d.interruptor === false) return "global";
  if (d.org_habilitada === false) return "org";
  if (d.derecho === false && role === "user") return "plan";
  if (d.solo_duenos === true && !isOwner) return "owners";
  return null;
}
