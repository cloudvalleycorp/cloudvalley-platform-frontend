import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, TextAreaField, TextField, SelectField, ThirdPartyText } from "@/components/ds";
import { FormDialog } from "@/components/FormDialog";
import { useWriteEntry } from "@/hooks/useMemory";
import { buildWriteBody, fetchListEntries, memoryErrorKind, type MemoryEntry, type WriteResult } from "@/lib/memory";
import { safeOrNull, safeText, typeLabel } from "@/lib/memoryFormat";
import { markThirdParty, memoryText, type Entity } from "@/lib/memoryText";
import { Marked } from "./Marked";
import { connectionName, writeFailure } from "./memoryLogic";
import { ReauthPanel } from "./ReauthPanel";

// Formulario de crear y editar una entrada a mano (flujo Memoria, A1, A2, A17). El servidor decide si queda aplicada o pendiente;
// la pantalla nunca da un cambio por guardado antes de su respuesta. Los límites son los del diseño (título 80, texto 500): el servidor es quien manda.

export const TITLE_MAX = 80;
export const TEXT_MAX = 500;

/** Tipos que se pueden crear a mano por organización (WE-2). `regla_de_metrica` no figura: la cambia la IA. */
export const TYPES_BY_ENTITY: Record<Entity, string[]> = {
  startup: ["criterion", "decision", "context", "glossary"],
  fondo: ["thesis", "tracking_criterion"],
};

export type Draft = { type: string; title: string; text: string };

type Field = "title" | "text";
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ");
const norm = (s: string) => s.trim().toLowerCase();

export function EntryFormDialog({
  mode,
  entry,
  initial,
  entries,
  entity,
  canConfirm,
  onClose,
  onSaved,
  onOpenExisting,
  onNeedLogin,
  onGone,
  onAlreadySaved,
}: {
  mode: "create" | "edit";
  entry?: MemoryEntry;
  /** Borrador para "Crear de nuevo" tras un Deshacer fallido. */
  initial?: Draft;
  /** Lista ya cargada: para buscar el título repetido sin pedir nada más (A17.2). */
  entries: MemoryEntry[];
  entity: Entity;
  canConfirm: boolean;
  onClose: () => void;
  onSaved: (result: WriteResult, info: { action: "create" | "replace"; entry?: MemoryEntry }) => void;
  onOpenExisting: (entry: MemoryEntry) => void;
  onNeedLogin: () => void;
  /** La entrada cambió o se archivó en otro lado (409 `not_in_use` o `stale`, 404): el formulario sigue con el borrador; la pantalla recarga la lista. */
  onGone?: () => void;
  /** Un reintento que ya se había guardado (A11, crear; o editar con 409 `not_in_use` cuando la versión vigente ya es la del borrador): se avisa y se cierra. `entry`: la versión vigente, si se conoce. */
  onAlreadySaved?: (entry?: MemoryEntry) => void;
}) {
  const write = useWriteEntry();
  const inFlight = useRef(false);
  const refs = { title: useRef<HTMLInputElement>(null), text: useRef<HTMLTextAreaElement>(null) };
  const edit = mode === "edit" && !!entry;
  const types = TYPES_BY_ENTITY[entity];
  // Snapshot local al abrir (B1): la edición no depende de que la lista siga trayendo la entrada.
  const snapshot = useRef<MemoryEntry | undefined>(entry);
  const start: Draft = useMemo(
    () =>
      edit
        ? { type: entry!.type, title: safeText(entry!.title), text: safeText(entry!.text) }
        : (initial ? { type: initial.type, title: initial.title, text: initial.text } : { type: types[0], title: "", text: "" }),
    // El borrador inicial se fija al abrir: una relectura de la lista no pisa lo que la persona escribe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [draft, setDraft] = useState<Draft>(start);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<MemoryEntry | "unknown" | null>(null);
  const [reauth, setReauth] = useState(false);
  const [gone, setGone] = useState(false);

  const changed = draft.title.trim() !== start.title.trim() || draft.text.trim() !== start.text.trim();
  const overLimit = draft.title.length > TITLE_MAX || draft.text.length > TEXT_MAX;
  const submitDisabled = write.isPending || overLimit || gone || (edit ? !changed : false);

  const focusField = (f: Field) => setTimeout(() => refs[f].current?.focus(), 0);
  useEffect(() => {
    if (!gone) setFormError(null);
  }, [draft, gone]);

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
    setDuplicate(null);
    setReauth(false);
  };

  const snap = snapshot.current;
  // Aviso de Editar: solo si la versión vigente la escribió una IA y no la editó una persona todavía (A18 H2).
  const fromAi = edit && snap!.edited_by_person !== true && (!!snap!.ai_session || snap!.has_connection === true || !!snap!.connection);
  // Sin `sesion_ia` (una persona sin permiso para ver la IA) el nombre puede venir en la propia conexión de la entrada.
  const person = connectionName(snap ? [snap, ...entries] : entries, snap?.ai_session) ?? safeOrNull(snap?.connection?.person_name);
  const client = snap?.connection ? safeOrNull(snap.connection.client) : null;
  const notice = !fromAi
    ? null
    : person && client
      ? (canConfirm ? memoryText.write_edit_notice_ai : memoryText.write_edit_notice_ai_pending)(person, client, markThirdParty)
      : canConfirm
        ? memoryText.write_edit_notice_ai_unknown
        : memoryText.write_edit_notice_ai_unknown_pending;
  const fragment = edit ? safeOrNull(snap!.source_fragment) : null;
  // Motivo que anotó la IA: solo se muestra, no se edita.
  const reason = edit ? safeOrNull(snap!.reason) : null;

  const submit = async () => {
    if (inFlight.current || write.isPending || gone) return;
    const next: Partial<Record<Field, string>> = {};
    if (!draft.title.trim()) next.title = memoryText.write_title_required;
    if (!draft.text.trim()) next.text = memoryText.write_text_required;
    if (Object.keys(next).length > 0) {
      setErrors(next);
      focusField((["title", "text"] as Field[]).find((f) => next[f])!);
      return;
    }
    inFlight.current = true;
    setFormError(null);
    setDuplicate(null);
    const action = edit ? "replace" : "create";
    try {
      const body = buildWriteBody({
        action,
        entry_id: edit ? entry!.entry_id : null,
        type: draft.type,
        title: draft.title.trim(),
        text: draft.text.trim(),
        reason: null,
      });
      const result = await write.mutateAsync(body);
      onSaved(result, { action, entry });
    } catch (e) {
      const f = writeFailure(e, { action, entity });
      if (f.type === "login") return onNeedLogin();
      if (f.type === "reauth") return setReauth(true);
      if (f.type === "field") {
        setErrors({ [f.field]: f.text });
        return focusField(f.field);
      }
      if (f.type === "reload" && edit && memoryErrorKind(e) === "not_in_use") {
        // Un reintento de editar que ya se había guardado devuelve 409 igual que un conflicto real: se relee la lista y se compara.
        try {
          const fresh = (await fetchListEntries()).entries;
          const same = fresh.find(
            (x) => x.state === "in_use" && x.type === draft.type && norm(safeText(x.title)) === norm(draft.title) && safeText(x.text).trim() === draft.text.trim(),
          );
          if (same) {
            onAlreadySaved?.(same);
            return;
          }
        } catch {
          /* sin la lista se muestra el aviso de siempre */
        }
      }
      if (f.type === "reload") {
        // B1: el formulario NO desaparece. Queda el borrador y el aviso; solo Copiar y Cerrar. La lista se recarga detrás.
        setGone(true);
        setFormError(f.text);
        onGone?.();
        return;
      }
      if (f.type === "topic_exists") {
        if (edit) {
          setErrors({ title: memoryText.write_topic_exists_edit });
          return focusField("title");
        }
        // A11: un reintento de crear devuelve 409 igual que un conflicto real; se relee la lista y se compara.
        let fresh = entries;
        try {
          fresh = (await fetchListEntries()).entries;
        } catch {
          /* se usa la lista ya cargada */
        }
        const same = fresh.find((x) => x.state === "in_use" && norm(safeText(x.title)) === norm(draft.title));
        if (same && same.type === draft.type && norm(safeText(same.title)) === norm(draft.title) && safeText(same.text).trim() === draft.text.trim()) {
          onAlreadySaved?.();
          return;
        }
        setDuplicate(same ?? "unknown");
        setErrors({ title: same ? memoryText.write_topic_exists_create : memoryText.write_topic_exists_create_no_button });
        return focusField("title");
      }
      setFormError(f.text);
    } finally {
      inFlight.current = false;
    }
  };

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(`${draft.title}\n\n${draft.text}`);
      toast.success(memoryText.write_copied);
    } catch {
      toast.error(memoryText.write_copy_error);
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      size="regular"
      // En Editar, el Tipo es de solo lectura: el foco inicial va al Título, el primer campo editable. En Crear cae en el Tipo (editable).
      onOpenAutoFocus={
        edit
          ? (ev) => {
              ev.preventDefault();
              refs.title.current?.focus();
            }
          : undefined
      }
      title={edit ? memoryText.write_edit_title : memoryText.write_create_title}
      description={edit ? memoryText.write_edit_desc : memoryText.write_create_desc}
      submitLabel={write.isPending ? memoryText.write_saving : edit ? memoryText.write_save : memoryText.write_create_submit}
      cancelLabel={memoryText.write_cancel}
      onSubmit={() => void submit()}
      busy={write.isPending}
      submitDisabled={submitDisabled}
      error={formError}
      footer={
        gone ? (
          <>
            <Button variant="secondary" onClick={() => void copyDraft()}>
              {memoryText.write_copy}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {memoryText.revert_close}
            </Button>
          </>
        ) : undefined
      }
    >
      {entity === "fondo" && <p className="text-base text-text-secondary">{memoryText.fund_memory_notice}</p>}
      {notice && (
        <p className="text-base text-text">
          <Marked text={notice} strong />
        </p>
      )}
      {edit ? (
        // Mismo campo del catálogo que Título y Texto (misma etiqueta), de solo lectura: el tipo no se cambia.
        <TextField label={memoryText.write_field_type} value={typeLabel(draft.type)} readOnly aria-readonly="true" hint={memoryText.write_type_fixed_hint} />
      ) : (
        <SelectField
          label={memoryText.write_field_type}
          hint={memoryText.write_type_help[draft.type]}
          value={draft.type}
          onChange={(e) => update({ type: e.target.value })}
        >
          {types.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </SelectField>
      )}
      <TextField
        ref={refs.title}
        label={memoryText.write_field_title}
        value={draft.title}
        onChange={(e) => update({ title: oneLine(e.target.value) })}
        hint={memoryText.write_counter(draft.title.length, TITLE_MAX)}
        error={errors.title}
        autoComplete="off"
      />
      {duplicate && duplicate !== "unknown" && (
        <Button size="sm" variant="secondary" onClick={() => onOpenExisting(duplicate)}>
          {memoryText.write_topic_exists_open}
        </Button>
      )}
      <TextAreaField
        ref={refs.text}
        label={memoryText.write_field_text}
        rows={5}
        value={draft.text}
        onChange={(e) => update({ text: e.target.value })}
        hint={memoryText.write_counter(draft.text.length, TEXT_MAX)}
        error={errors.text}
      />
      <p className="text-sm text-text-secondary">{memoryText.write_personal_data_line}</p>
      {reason && <ThirdPartyText label={memoryText.proposal_reason_label} text={reason} />}
      {fragment && <ThirdPartyText label={memoryText.proposal_fragment_label} text={fragment} />}
      {reauth && <ReauthPanel body={memoryText.reauth_body_save} newTabHint={memoryText.reauth_newtab_save} />}
    </FormDialog>
  );
}
