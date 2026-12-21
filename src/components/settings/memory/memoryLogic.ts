import type { MemoriaErrorKind, RevertResult } from "@/lib/memoria";
import { memoriaText, type Entidad, type PideContext } from "@/lib/memoriaText";

// Reglas de presentación de las tarjetas y del diálogo de Deshacer (flujo Memoria, secciones 3.3 y 4.5).

/** Errores que dejan la propuesta sin posibilidad de confirmarla: Confirmar sale y queda Descartar. `hash_mismatch` se revisa y se puede volver a confirmar. */
export const BLOCKING: readonly MemoriaErrorKind[] = ["not_pending", "stale", "topic_conflict", "proposer_left", "proposal_tampered", "entries_limit", "chars_limit", "high_level_required"];

export function proposalErrorText(kind: MemoriaErrorKind, ctx: PideContext): string {
  switch (kind) {
    case "hash_mismatch":
      return memoriaText.hash_mismatch;
    case "not_pending":
      return memoriaText.not_pending;
    case "stale":
      return memoriaText.stale(ctx);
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
    default:
      return memoriaText.generic_action_error;
  }
}

/** Mensaje del toast según lo que respondió el servidor (sección 4.5). */
export function revertToastText(r: RevertResult, entidad: Entidad, disconnected: boolean): string {
  let msg =
    r.omitidas > 0
      ? memoriaText.revert_partial(r.revertidas, r.omitidas, r.omitidas_sin_permiso, entidad)
      : r.revertidas === 0 && r.descartadas === 0
        ? memoriaText.revert_nothing
        : memoriaText.revert_done(r.revertidas, r.descartadas);
  if (r.truncado) msg = `${msg} ${memoriaText.revert_truncated}`;
  return disconnected ? `${memoriaText.disconnected_prefix} ${msg}` : msg;
}
