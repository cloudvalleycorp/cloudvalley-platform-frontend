import { AlertCircle, Clock } from "lucide-react";
import { Badge, Button, ThirdPartyText } from "@/components/ds";
import type { MemoriaErrorKind, Proposal } from "@/lib/memoria";
import { actionLabel, daysUntil, formatMemoryDate, isExpired, safeOrNull, safeText, typeLabel } from "@/lib/memoriaFormat";
import { markThirdParty, memoriaText, type PideContext } from "@/lib/memoriaText";
import { Marked } from "./Marked";
import { BLOCKING, proposalErrorText } from "./memoryLogic";
import { ReauthPanel } from "./ReauthPanel";
import styles from "./memory.module.css";

/**
 * Contenido de una propuesta por confirmar. Va dentro de una fila de lista (sin recuadro propio): un recuadro de
 * tercero para el título y el texto (dos si es un cambio, con "Dice hoy"); motivo y fragmento son líneas de texto plano.
 * Todos los Confirmar son secondary: ninguno empuja a confirmar (decisión C-2).
 */
export function ProposalCard({
  proposal: p,
  ctx,
  error,
  busy,
  reauth,
  onConfirm,
  onDiscard,
}: {
  proposal: Proposal;
  ctx: PideContext;
  error: MemoriaErrorKind | null;
  busy: boolean;
  reauth: boolean;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  const expired = isExpired(p.expires_at);
  const blocked = !!error && BLOCKING.includes(error);
  const canConfirm = !expired && !blocked;
  const archive = p.accion === "archivar";
  const before = p.diff?.antes ?? null;
  const replace = p.accion === "reemplazar";
  const same = (a: unknown, b: unknown) => safeText(a).trim() === safeText(b).trim();
  const titleChanged = !!before && !same(before.titulo, p.titulo);
  const textChanged = !!before && !same(before.texto, p.texto);
  const fecha = formatMemoryDate(p.created_at) ?? memoriaText.date_unknown;
  const cliente = safeText(p.conexion?.cliente);
  const nombre = safeOrNull(p.proponente_nombre);
  const origin =
    p.propuesta_por_ti && p.conexion
      ? memoriaText.proposal_origin_own(fecha, cliente, markThirdParty)
      : p.conexion
        ? memoriaText.proposal_origin(fecha, nombre, cliente, markThirdParty)
        : memoriaText.proposal_origin_no_connection(fecha, nombre, markThirdParty);
  const days = daysUntil(p.expires_at);
  const metric = safeOrNull(p.metric_id);
  const day = formatMemoryDate(p.fecha);
  const reason = safeOrNull(p.motivo);
  const fragment = safeOrNull(p.fragmento_fuente);

  return (
    <div className="flex w-full min-w-0 flex-col gap-3" data-proposal-id={p.proposal_id}>
      <div tabIndex={-1} role="group" aria-label={`${actionLabel(p.accion)}, ${typeLabel(p.tipo)}`} data-proposal-focus={p.proposal_id} className={`flex flex-wrap gap-2 ${styles.focusable}`}>
        <Badge variant="neutral">{actionLabel(p.accion)}</Badge>
        <Badge variant="neutral">{typeLabel(p.tipo)}</Badge>
      </div>

      {before && replace ? (
        <>
          {titleChanged ? (
            <>
              <ThirdPartyText label={memoriaText.proposal_title_today} text={safeText(before.titulo)} />
              <ThirdPartyText label={memoriaText.proposal_title_new} text={safeText(p.titulo)} />
            </>
          ) : (
            <p className="text-sm text-text-secondary">{memoriaText.proposal_title_same}</p>
          )}
          {textChanged ? (
            <>
              <ThirdPartyText label={memoriaText.proposal_text_today} text={safeText(before.texto)} />
              <ThirdPartyText label={memoriaText.proposal_text_new} text={safeText(p.texto)} />
            </>
          ) : (
            <p className="text-sm text-text-secondary">{memoriaText.proposal_text_same}</p>
          )}
        </>
      ) : (
        <>
          {before && (
            <ThirdPartyText label={archive ? memoriaText.proposal_label_archive : memoriaText.proposal_label_before} title={safeOrNull(before.titulo)} text={safeText(before.texto)} />
          )}
          <ThirdPartyText label={memoriaText.third_party_label} title={safeOrNull(p.titulo)} text={safeText(p.texto)} />
        </>
      )}

      {(metric || day) && (
        <p className="text-sm text-text-secondary">
          {metric && <span>{memoriaText.proposal_metric(metric)}</span>}
          {metric && day && " · "}
          {day && memoriaText.proposal_date(day)}
        </p>
      )}
      {reason && <ThirdPartyText label={memoriaText.proposal_reason_label} text={reason} />}
      {fragment && (
        <p dir="auto" className={`text-sm text-text-secondary ${styles.plain}`}>
          <span className="font-medium">{memoriaText.proposal_fragment_label}: </span>
          {fragment}
        </p>
      )}

      <p className="text-sm text-text-secondary">
        <Marked text={origin} />
      </p>

      {expired ? (
        <p role="status" className="text-base text-text">
          {memoriaText.proposal_expired_inline(ctx)}
        </p>
      ) : (
        days !== null && (
          <p className={days <= 3 ? "flex items-center gap-1 text-sm font-medium text-text" : "text-sm text-text-secondary"}>
            {days <= 3 && <Clock className={styles.icon} aria-hidden="true" />}
            {memoriaText.proposal_expires_days(days)}
          </p>
        )
      )}

      {error && (
        <p role="alert" className="flex items-start gap-2 text-base text-danger">
          <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
          {error === "topic_exists" ? <Marked text={memoriaText.proposal_topic_exists_card(safeText(p.titulo), markThirdParty)} /> : <span>{proposalErrorText(error, ctx, !p.conexion)}</span>}
        </p>
      )}
      {reauth && <ReauthPanel body={memoriaText.reauth_body_confirm} newTabHint={memoriaText.reauth_newtab_confirm} />}

      <div className="flex flex-wrap items-center gap-2">
        {canConfirm && (
          <Button size="sm" variant="secondary" onClick={onConfirm} disabled={busy}>
            {memoriaText.proposal_confirm}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDiscard} disabled={busy}>
          {memoriaText.proposal_discard}
        </Button>
      </div>
    </div>
  );
}
