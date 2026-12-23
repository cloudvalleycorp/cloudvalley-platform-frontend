import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, TextAreaField, TextField, SelectField, ThirdPartyText } from "@/components/ds";
import { FormDialog } from "@/components/FormDialog";
import { useWriteEntry } from "@/hooks/useMemoria";
import { buildWriteBody, fetchListEntries, memoriaErrorKind, type MemoryEntry, type WriteResult } from "@/lib/memoria";
import { safeOrNull, safeText, typeLabel } from "@/lib/memoriaFormat";
import { markThirdParty, memoriaText, type Entidad } from "@/lib/memoriaText";
import { Marked } from "./Marked";
import { nombreConexion, writeFailure } from "./memoryLogic";
import { ReauthPanel } from "./ReauthPanel";

// Formulario de crear y editar una entrada a mano (flujo Memoria, A1, A2, A17). El servidor decide si queda aplicada o pendiente;
// la pantalla nunca da un cambio por guardado antes de su respuesta. Los límites son los del diseño (título 80, texto 500): el servidor es quien manda.

export const TITLE_MAX = 80;
export const TEXT_MAX = 500;

/** Tipos que se pueden crear a mano por organización (WE-2). `regla_de_metrica` no figura: la cambia la IA. */
export const TYPES_BY_ENTITY: Record<Entidad, string[]> = {
  startup: ["criterio", "decision", "contexto", "glosario"],
  fondo: ["tesis", "criterio_de_seguimiento"],
};

export type Draft = { tipo: string; titulo: string; texto: string };

type Field = "titulo" | "texto";
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ");
const norm = (s: string) => s.trim().toLowerCase();

export function EntryFormDialog({
  mode,
  entry,
  initial,
  entries,
  entidad,
  puedeConfirmar,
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
  entidad: Entidad;
  puedeConfirmar: boolean;
  onClose: () => void;
  onSaved: (result: WriteResult, info: { accion: "crear" | "reemplazar"; entry?: MemoryEntry }) => void;
  onOpenExisting: (entry: MemoryEntry) => void;
  onNeedLogin: () => void;
  /** La entrada cambió o se archivó en otro lado (409 `not_in_use` o `stale`, 404): el formulario sigue con el borrador; la pantalla recarga la lista. */
  onGone?: () => void;
  /** Un reintento que ya se había guardado (A11, crear; o editar con 409 `not_in_use` cuando la versión vigente ya es la del borrador): se avisa y se cierra. `entry`: la versión vigente, si se conoce. */
  onAlreadySaved?: (entry?: MemoryEntry) => void;
}) {
  const write = useWriteEntry();
  const inFlight = useRef(false);
  const refs = { titulo: useRef<HTMLInputElement>(null), texto: useRef<HTMLTextAreaElement>(null) };
  const edit = mode === "edit" && !!entry;
  const types = TYPES_BY_ENTITY[entidad];
  // Snapshot local al abrir (B1): la edición no depende de que la lista siga trayendo la entrada.
  const snapshot = useRef<MemoryEntry | undefined>(entry);
  const start: Draft = useMemo(
    () =>
      edit
        ? { tipo: entry!.tipo, titulo: safeText(entry!.titulo), texto: safeText(entry!.texto) }
        : (initial ? { tipo: initial.tipo, titulo: initial.titulo, texto: initial.texto } : { tipo: types[0], titulo: "", texto: "" }),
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

  const changed = draft.titulo.trim() !== start.titulo.trim() || draft.texto.trim() !== start.texto.trim();
  const overLimit = draft.titulo.length > TITLE_MAX || draft.texto.length > TEXT_MAX;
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
  const fromAi = edit && snap!.editada_por_persona !== true && (!!snap!.sesion_ia || snap!.tiene_conexion === true || !!snap!.conexion);
  // Sin `sesion_ia` (una persona sin permiso para ver la IA) el nombre puede venir en la propia conexión de la entrada.
  const persona = nombreConexion(snap ? [snap, ...entries] : entries, snap?.sesion_ia) ?? safeOrNull(snap?.conexion?.persona_nombre);
  const cliente = snap?.conexion ? safeOrNull(snap.conexion.cliente) : null;
  const notice = !fromAi
    ? null
    : persona && cliente
      ? (puedeConfirmar ? memoriaText.write_edit_notice_ai : memoriaText.write_edit_notice_ai_pending)(persona, cliente, markThirdParty)
      : puedeConfirmar
        ? memoriaText.write_edit_notice_ai_unknown
        : memoriaText.write_edit_notice_ai_unknown_pending;
  const fragment = edit ? safeOrNull(snap!.fragmento_fuente) : null;
  // Motivo que anotó la IA: solo se muestra, no se edita.
  const reason = edit ? safeOrNull(snap!.motivo) : null;

  const submit = async () => {
    if (inFlight.current || write.isPending || gone) return;
    const next: Partial<Record<Field, string>> = {};
    if (!draft.titulo.trim()) next.titulo = memoriaText.write_title_required;
    if (!draft.texto.trim()) next.texto = memoriaText.write_text_required;
    if (Object.keys(next).length > 0) {
      setErrors(next);
      focusField((["titulo", "texto"] as Field[]).find((f) => next[f])!);
      return;
    }
    inFlight.current = true;
    setFormError(null);
    setDuplicate(null);
    const accion = edit ? "reemplazar" : "crear";
    try {
      const body = buildWriteBody({
        accion,
        entrada_id: edit ? entry!.entry_id : null,
        tipo: draft.tipo,
        titulo: draft.titulo.trim(),
        texto: draft.texto.trim(),
        motivo: null,
      });
      const result = await write.mutateAsync(body);
      onSaved(result, { accion, entry });
    } catch (e) {
      const f = writeFailure(e, { accion, entidad });
      if (f.type === "login") return onNeedLogin();
      if (f.type === "reauth") return setReauth(true);
      if (f.type === "field") {
        setErrors({ [f.campo]: f.text });
        return focusField(f.campo);
      }
      if (f.type === "reload" && edit && memoriaErrorKind(e) === "not_in_use") {
        // Un reintento de editar que ya se había guardado devuelve 409 igual que un conflicto real: se relee la lista y se compara.
        try {
          const fresh = (await fetchListEntries()).entradas;
          const same = fresh.find(
            (x) => x.estado === "en_uso" && x.tipo === draft.tipo && norm(safeText(x.titulo)) === norm(draft.titulo) && safeText(x.texto).trim() === draft.texto.trim(),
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
          setErrors({ titulo: memoriaText.write_topic_exists_edit });
          return focusField("titulo");
        }
        // A11: un reintento de crear devuelve 409 igual que un conflicto real; se relee la lista y se compara.
        let fresh = entries;
        try {
          fresh = (await fetchListEntries()).entradas;
        } catch {
          /* se usa la lista ya cargada */
        }
        const same = fresh.find((x) => x.estado === "en_uso" && norm(safeText(x.titulo)) === norm(draft.titulo));
        if (same && same.tipo === draft.tipo && norm(safeText(same.titulo)) === norm(draft.titulo) && safeText(same.texto).trim() === draft.texto.trim()) {
          onAlreadySaved?.();
          return;
        }
        setDuplicate(same ?? "unknown");
        setErrors({ titulo: same ? memoriaText.write_topic_exists_create : memoriaText.write_topic_exists_create_no_button });
        return focusField("titulo");
      }
      setFormError(f.text);
    } finally {
      inFlight.current = false;
    }
  };

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(`${draft.titulo}\n\n${draft.texto}`);
      toast.success(memoriaText.write_copied);
    } catch {
      toast.error(memoriaText.write_copy_error);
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
              refs.titulo.current?.focus();
            }
          : undefined
      }
      title={edit ? memoriaText.write_edit_title : memoriaText.write_create_title}
      description={edit ? memoriaText.write_edit_desc : memoriaText.write_create_desc}
      submitLabel={write.isPending ? memoriaText.write_saving : edit ? memoriaText.write_save : memoriaText.write_create_submit}
      cancelLabel={memoriaText.write_cancel}
      onSubmit={() => void submit()}
      busy={write.isPending}
      submitDisabled={submitDisabled}
      error={formError}
      footer={
        gone ? (
          <>
            <Button variant="secondary" onClick={() => void copyDraft()}>
              {memoriaText.write_copy}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {memoriaText.revert_close}
            </Button>
          </>
        ) : undefined
      }
    >
      {entidad === "fondo" && <p className="text-base text-text-secondary">{memoriaText.fund_memory_notice}</p>}
      {notice && (
        <p className="text-base text-text">
          <Marked text={notice} strong />
        </p>
      )}
      {edit ? (
        // Mismo campo del catálogo que Título y Texto (misma etiqueta), de solo lectura: el tipo no se cambia.
        <TextField label={memoriaText.write_field_type} value={typeLabel(draft.tipo)} readOnly aria-readonly="true" hint={memoriaText.write_type_fixed_hint} />
      ) : (
        <SelectField
          label={memoriaText.write_field_type}
          hint={memoriaText.write_type_help[draft.tipo]}
          value={draft.tipo}
          onChange={(e) => update({ tipo: e.target.value })}
        >
          {types.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </SelectField>
      )}
      <TextField
        ref={refs.titulo}
        label={memoriaText.write_field_title}
        value={draft.titulo}
        onChange={(e) => update({ titulo: oneLine(e.target.value) })}
        hint={memoriaText.write_counter(draft.titulo.length, TITLE_MAX)}
        error={errors.titulo}
        autoComplete="off"
      />
      {duplicate && duplicate !== "unknown" && (
        <Button size="sm" variant="secondary" onClick={() => onOpenExisting(duplicate)}>
          {memoriaText.write_topic_exists_open}
        </Button>
      )}
      <TextAreaField
        ref={refs.texto}
        label={memoriaText.write_field_text}
        rows={5}
        value={draft.texto}
        onChange={(e) => update({ texto: e.target.value })}
        hint={memoriaText.write_counter(draft.texto.length, TEXT_MAX)}
        error={errors.texto}
      />
      <p className="text-sm text-text-secondary">{memoriaText.write_personal_data_line}</p>
      {reason && <ThirdPartyText label={memoriaText.proposal_reason_label} text={reason} />}
      {fragment && <ThirdPartyText label={memoriaText.proposal_fragment_label} text={fragment} />}
      {reauth && <ReauthPanel body={memoriaText.reauth_body_save} newTabHint={memoriaText.reauth_newtab_save} />}
    </FormDialog>
  );
}
