import { AlertCircle, Clock } from "lucide-react";
import { Badge, Button, ThirdPartyText } from "@/components/ds";
import type { MemoryErrorKind, Proposal } from "@/lib/memory";
import { actionLabel, daysUntil, formatMemoryDate, isExpired, safeOrNull, safeText, typeLabel } from "@/lib/memoryFormat";
import { markThirdParty, memoryText, type AskContext } from "@/lib/memoryText";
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
  ctx: AskContext;
  error: MemoryErrorKind | null;
  busy: boolean;
  reauth: boolean;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  const expired = isExpired(p.expires_at);
  const blocked = !!error && BLOCKING.includes(error);
  const canConfirm = !expired && !blocked;
  const archive = p.action === "archive";
  const before = p.diff?.before ?? null;
  const replace = p.action === "replace";
  const same = (a: unknown, b: unknown) => safeText(a).trim() === safeText(b).trim();
  const titleChanged = !!before && !same(before.title, p.title);
  const textChanged = !!before && !same(before.text, p.text);
  const date = formatMemoryDate(p.created_at) ?? memoryText.date_unknown;
  const client = safeText(p.connection?.client);
  const name = safeOrNull(p.proposer_name);
  const origin =
    p.proposed_by_you && p.connection
      ? memoryText.proposal_origin_own(date, client, markThirdParty)
      : p.connection
        ? memoryText.proposal_origin(date, name, client, markThirdParty)
        : memoryText.proposal_origin_no_connection(date, name, markThirdParty);
  const days = daysUntil(p.expires_at);
  const metric = safeOrNull(p.metric_id);
  const day = formatMemoryDate(p.date);
  const reason = safeOrNull(p.reason);
  const fragment = safeOrNull(p.source_fragment);

  return (
    <div className="flex w-full min-w-0 flex-col gap-3" data-proposal-id={p.proposal_id}>
      <div tabIndex={-1} role="group" aria-label={`${actionLabel(p.action)}, ${typeLabel(p.type)}`} data-proposal-focus={p.proposal_id} className={`flex flex-wrap gap-2 ${styles.focusable}`}>
        <Badge variant="neutral">{actionLabel(p.action)}</Badge>
        <Badge variant="neutral">{typeLabel(p.type)}</Badge>
      </div>

      {before && replace ? (
        <>
          {titleChanged ? (
            <>
              <ThirdPartyText label={memoryText.proposal_title_today} text={safeText(before.title)} />
              <ThirdPartyText label={memoryText.proposal_title_new} text={safeText(p.title)} />
            </>
          ) : (
            <p className="text-sm text-text-secondary">{memoryText.proposal_title_same}</p>
          )}
          {textChanged ? (
            <>
              <ThirdPartyText label={memoryText.proposal_text_today} text={safeText(before.text)} />
              <ThirdPartyText label={memoryText.proposal_text_new} text={safeText(p.text)} />
            </>
          ) : (
            <p className="text-sm text-text-secondary">{memoryText.proposal_text_same}</p>
          )}
        </>
      ) : (
        <>
          {before && (
            <ThirdPartyText label={archive ? memoryText.proposal_label_archive : memoryText.proposal_label_before} title={safeOrNull(before.title)} text={safeText(before.text)} />
          )}
          <ThirdPartyText label={memoryText.third_party_label} title={safeOrNull(p.title)} text={safeText(p.text)} />
        </>
      )}

      {(metric || day) && (
        <p className="text-sm text-text-secondary">
          {metric && <span>{memoryText.proposal_metric(metric)}</span>}
          {metric && day && " · "}
          {day && memoryText.proposal_date(day)}
        </p>
      )}
      {reason && <ThirdPartyText label={memoryText.proposal_reason_label} text={reason} />}
      {fragment && (
        <p dir="auto" className={`text-sm text-text-secondary ${styles.plain}`}>
          <span className="font-medium">{memoryText.proposal_fragment_label}: </span>
          {fragment}
        </p>
      )}

      <p className="text-sm text-text-secondary">
        <Marked text={origin} />
      </p>

      {expired ? (
        <p role="status" className="text-base text-text">
          {memoryText.proposal_expired_inline(ctx)}
        </p>
      ) : (
        days !== null && (
          <p className={days <= 3 ? "flex items-center gap-1 text-sm font-medium text-text" : "text-sm text-text-secondary"}>
            {days <= 3 && <Clock className={styles.icon} aria-hidden="true" />}
            {memoryText.proposal_expires_days(days)}
          </p>
        )
      )}

      {error && (
        <p role="alert" className="flex items-start gap-2 text-base text-danger">
          <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
          {error === "topic_exists" ? <Marked text={memoryText.proposal_topic_exists_card(safeText(p.title), markThirdParty)} /> : <span>{proposalErrorText(error, ctx, !p.connection)}</span>}
        </p>
      )}
      {reauth && <ReauthPanel body={memoryText.reauth_body_confirm} newTabHint={memoryText.reauth_newtab_confirm} />}

      <div className="flex flex-wrap items-center gap-2">
        {canConfirm && (
          <Button size="sm" variant="secondary" onClick={onConfirm} disabled={busy}>
            {memoryText.proposal_confirm}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDiscard} disabled={busy}>
          {memoryText.proposal_discard}
        </Button>
      </div>
    </div>
  );
}
