import { useRef } from "react";
import { ActionLink, Badge, Button, ThirdPartyText } from "@/components/ds";
import { FormDialog } from "@/components/FormDialog";
import type { MemoryEntry } from "@/lib/memoria";
import { formatMemoryDate, formatMemoryDateTime, safeOrNull, safeText, typeLabel } from "@/lib/memoriaFormat";
import { markThirdParty, memoriaText } from "@/lib/memoriaText";
import { Marked } from "./Marked";
import { nombreConexion } from "./memoryLogic";
import { ReauthPanel } from "./ReauthPanel";
import styles from "./memory.module.css";

/**
 * Detalle de una entrada (referencia: la memoria de Claude). El título de la entrada es el título del diálogo (texto plano, nunca HTML);
 * el texto, el motivo y el fragmento van en el recuadro de tercero. Editar y Archivar son botones de la entrada: el servidor decide si se pueden.
 * El foco inicial va al título: la primera acción del pie no es masiva ni destructiva (Deshacer todo… queda fuera del foco automático).
 * Archivar no pide confirmación: avisa con "Deshacer". "Deshacer todo lo que anotó esta IA" solo se ofrece si quien mira puede confirmar.
 */
export function EntryDetailDialog({
  entry: e,
  entries,
  canRevert,
  busy,
  error,
  reauth,
  reauthBody,
  onClose,
  onEdit,
  onArchive,
  onRevert,
}: {
  entry: MemoryEntry;
  /** Para resolver quién conectó la IA (puede venir en otra entrada de la misma conexión). */
  entries: MemoryEntry[];
  canRevert: boolean;
  busy: boolean;
  error: string | null;
  reauth: boolean;
  /** Texto propio del panel (p. ej. tras desconectar la IA); sin él, el texto estándar. */
  reauthBody?: string;
  onClose: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onRevert: () => void;
}) {
  const day = formatMemoryDate(e.fecha);
  const updated = formatMemoryDateTime(e.actualizado_at);
  const metric = safeOrNull(e.metric_id);
  const reason = safeOrNull(e.motivo);
  const fragment = safeOrNull(e.fragmento_fuente);
  const author = safeOrNull(e.autor_nombre);
  // Quien conectó la IA: mismo helper que en el diálogo de deshacer y en el aviso de Editar (sin caer en el autor).
  const originName = nombreConexion([e, ...entries], e.sesion_ia);
  const confirmedBy = safeOrNull(e.quien_confirmo_nombre);
  const cliente = e.conexion ? safeText(e.conexion.cliente) : null;
  const edited = e.editada_por_persona === true;
  const rule = e.tipo === "regla_de_metrica";
  const title = safeOrNull(e.titulo) ?? typeLabel(e.tipo);
  const titleRef = useRef<HTMLSpanElement>(null);
  // Al pulsar Editar el detalle se desmonta y el diálogo de edición ya tomó el foco: devolverlo a la fila de atrás lo haría pasar
  // por fuera y, al recuperarlo el diálogo de edición, dejaría el Título seleccionado entero. Otras vías de cierre conservan el comportamiento por defecto.
  const closingToEdit = useRef(false);
  return (
    <FormDialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      size="regular"
      title={
        <span ref={titleRef} tabIndex={-1} className={styles.focusable}>
          {title}
        </span>
      }
      onOpenAutoFocus={(ev) => {
        ev.preventDefault();
        titleRef.current?.focus();
      }}
      onCloseAutoFocus={(ev) => {
        if (closingToEdit.current) ev.preventDefault();
      }}
      description={memoriaText.entry_detail_desc}
      busy={busy}
      error={error}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              closingToEdit.current = true;
              onEdit();
            }}
            disabled={rule || busy}
          >
            {memoriaText.entry_edit}
          </Button>
          <Button variant="danger" onClick={onArchive} disabled={busy}>
            {memoriaText.entry_archive}
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="neutral">{typeLabel(e.tipo)}</Badge>
      </div>
      <ThirdPartyText label={memoriaText.entry_third_party_label} text={safeText(e.texto)} />
      {(metric || day) && (
        <p className="text-sm text-text-secondary">
          {metric && <span>{memoriaText.proposal_metric(metric)}</span>}
          {metric && day && " · "}
          {day && memoriaText.proposal_date(day)}
        </p>
      )}
      {reason && <ThirdPartyText label={memoriaText.proposal_reason_label} text={reason} />}
      {fragment && <ThirdPartyText label={memoriaText.proposal_fragment_label} text={fragment} />}
      <p className="text-sm text-text-secondary">
        <Marked
          text={
            edited
              ? e.sesion_ia
                ? memoriaText.entry_edited_from_ai(author, originName, markThirdParty)
                : memoriaText.entry_edited_by(author, markThirdParty)
              : cliente !== null
                ? memoriaText.entry_origin(originName, cliente, markThirdParty)
                : memoriaText.entry_origin_no_connection(originName ?? author, markThirdParty)
          }
        />
        {confirmedBy && confirmedBy !== author && (
          <>
            {" "}
            <Marked text={memoriaText.entry_confirmed_by(confirmedBy, markThirdParty)} />
          </>
        )}
      </p>
      {updated && <p className={`text-sm text-text-secondary ${styles.plain}`}>{memoriaText.entry_last_update(updated)}</p>}
      {rule && <p className="text-sm text-text-secondary">{memoriaText.write_regla_metrica_edit}</p>}
      {canRevert && e.sesion_ia && (
        <div className="space-y-2">
          {edited && <p className="text-sm text-text-secondary">{memoriaText.entry_edited_keeps}</p>}
          {/* Alineado al borde del contenido: ActionLink compensa su relleno lateral con su margen. aria-disabled y no disabled, para no perder el foco. */}
          <ActionLink asChild disabled={busy} onClick={onRevert}>
            <button type="button">
              {memoriaText.revert_button}
            </button>
          </ActionLink>
        </div>
      )}
      {reauth && <ReauthPanel body={reauthBody} />}
    </FormDialog>
  );
}
