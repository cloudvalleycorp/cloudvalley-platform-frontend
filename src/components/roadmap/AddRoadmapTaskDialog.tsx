import { useEffect, useRef, useState } from "react";
import { AlertCircle, ChevronDown } from "lucide-react";
import { FormDialog } from "@/components/FormDialog";
import { Button, Checkbox, SelectField, TextAreaField, TextField } from "@/components/ds";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useRoadmapCatalogMutations } from "@/hooks/useRoadmapCatalogMutations";
import { CRITICALITY_LABELS, type Criticality } from "@/lib/roadmap";
import { buildUpsertBody, draftFromTask, emptyDraft, newClientRequestId, type EditableTask, type TaskDraft } from "@/lib/tasks";

export type { EditableTask } from "@/lib/tasks";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onSaved: () => void;
  // Ausente (startup): la tarea es para la propia startup, sin selector de destinatarios ni aviso por correo.
  // Presente (fondo): startups a las que se pide. Con hideTargetPicker se asume una sola (la de la
  // página actual) y se manda directo.
  companies?: { id: string; name: string }[];
  hideTargetPicker?: boolean;
  // Presente = modo edición: precarga el formulario y manda el id real de la tarea. Solo se mandan los
  // campos que cambiaste, así que lo que no tocás queda como estaba.
  task?: EditableTask | null;
  // "Solicitar documento" (Data Room) arranca con "Se completa con un documento" encendido.
  defaultRequiresDoc?: boolean;
  /** Quién crea la tarea: define el texto de ayuda de "Se completa con". Explícita en cada llamador. */
  audience: "startup" | "fund";
};

// D83: una tarea no pide pilar. Compartido entre "Agregar tarea propia" (startup), "Pedir una tarea" (fondo,
// creación) y la edición de una tarea ya creada. Título, descripción, vencimiento y startups a la vista;
// criticidad y "Se completa con" en "Más opciones".
export function AddRoadmapTaskDialog({
  open,
  onOpenChange,
  title,
  description,
  onSaved,
  companies,
  hideTargetPicker,
  task,
  defaultRequiresDoc,
  audience,
}: Props) {
  const { upsertTask } = useRoadmapCatalogMutations();
  const initial = () => (task ? draftFromTask(task) : emptyDraft({ requiresDoc: defaultRequiresDoc }));
  const [draft, setDraft] = useState<TaskDraft>(initial);
  const [targetIds, setTargetIds] = useState<string[]>(() => (companies && hideTargetPicker ? companies.map((c) => c.id) : []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // Uno por apertura del diálogo: los reintentos de un mismo alta lo reutilizan para que el servidor no duplique la tarea.
  const requestId = useRef(newClientRequestId());
  useEffect(() => {
    if (open) requestId.current = newClientRequestId();
  }, [open]);

  const picking = !task && !!companies && !hideTargetPicker;

  const resetAndOpenChange = (o: boolean) => {
    if (o) {
      setDraft(initial());
      setTargetIds(companies && hideTargetPicker ? companies.map((c) => c.id) : []);
      setError(null);
      setMoreOpen(false);
    }
    onOpenChange(o);
  };

  const save = async () => {
    if (saving) return;
    if (!draft.title.trim()) {
      setError("Pon un título para la tarea.");
      return;
    }
    if (picking && targetIds.length === 0) {
      setError("Elige al menos una startup.");
      return;
    }
    setError(null);
    setSaving(true);
    const body = buildUpsertBody(draft, {
      original: task,
      targetIds: task ? undefined : companies && hideTargetPicker ? companies.map((c) => c.id) : companies ? targetIds : undefined,
    });
    const ok = await upsertTask(task ? body : { ...body, client_request_id: requestId.current }, { targets: notifyTargets });
    setSaving(false);
    if (ok) {
      onOpenChange(false);
      onSaved();
    }
  };

  const notifyTargets = !task && companies ? companies.filter((c) => (hideTargetPicker ? true : targetIds.includes(c.id))) : [];
  const notifyNames = notifyTargets.map((c) => c.name);

  return (
    <FormDialog
      size="regular"
      open={open}
      onOpenChange={resetAndOpenChange}
      title={title}
      description={description}
      onSubmit={save}
      submitLabel={task ? "Guardar cambios" : companies ? "Pedir tarea" : "Agregar tarea"}
      busy={saving}
    >
      {/* El margen lateral deja lugar al anillo de foco dentro del área con scroll del diálogo. */}
      <div className="flex flex-col gap-4 px-1">
        <TextField
          label="Título"
          autoFocus
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="Ej: Subir cap table actualizada"
        />
        <TextAreaField
          label="Descripción"
          hint="Opcional. Se ve al abrir el detalle de la tarea."
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder="Qué hay que hacer"
          rows={2}
        />
        <div className="flex flex-col items-start gap-2">
          <TextField
            label="Vence"
            hint="Opcional"
            type="date"
            className="w-full"
            value={draft.due_date}
            onChange={(e) => setDraft({ ...draft, due_date: e.target.value })}
          />
          {task && draft.due_date && (
            <Button variant="ghost" size="sm" onClick={() => setDraft({ ...draft, due_date: "" })}>
              Quitar vencimiento
            </Button>
          )}
        </div>
        {picking && companies && (
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-2 text-base font-medium text-text">Startups a las que se la pides</legend>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-text-secondary">Elige al menos una. Solo les llega a las que elijas ahora.</p>
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                onClick={() => setTargetIds(targetIds.length === companies.length ? [] : companies.map((c) => c.id))}
              >
                {targetIds.length === companies.length ? "Quitar todas" : "Elegir todas"}
              </Button>
            </div>
            <div className="flex flex-col gap-3 rounded-btn border border-border p-3">
              {companies.map((c) => (
                <Checkbox
                  key={c.id}
                  label={c.name}
                  checked={targetIds.includes(c.id)}
                  onCheckedChange={() =>
                    setTargetIds(targetIds.includes(c.id) ? targetIds.filter((x) => x !== c.id) : [...targetIds, c.id])
                  }
                />
              ))}
            </div>
          </fieldset>
        )}
        <Collapsible open={moreOpen} onOpenChange={setMoreOpen} className="flex flex-col items-start gap-3">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" icon={<ChevronDown className={moreOpen ? "rotate-180" : undefined} aria-hidden="true" />}>
              Más opciones
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="flex w-full flex-col gap-4">
            <SelectField label="Prioridad" value={draft.criticality} onChange={(e) => setDraft({ ...draft, criticality: e.target.value as Criticality })}>
              {(Object.keys(CRITICALITY_LABELS) as Criticality[]).map((c) => (
                <option key={c} value={c}>
                  {CRITICALITY_LABELS[c]}
                </option>
              ))}
            </SelectField>
            <fieldset className="flex min-w-0 flex-col gap-3">
              <legend className="mb-2 text-base font-medium text-text">Se completa con</legend>
              <Checkbox
                label="Un documento en el Data Room"
                checked={draft.requires_doc}
                onCheckedChange={(c) => setDraft({ ...draft, requires_doc: c === true })}
              />
              <Checkbox
                label={audience === "fund" ? "Un Update que la startup te comparta" : "Un Reporte creado y compartido con tu fondo"}
                checked={draft.requires_report}
                onCheckedChange={(c) => setDraft({ ...draft, requires_report: c === true })}
              />
              <p className="text-xs text-text-secondary">
                {audience === "fund"
                  ? "La tarea se marca sola cuando la startup entrega lo que elijas. Si no eliges ninguna opción, la startup la marca como cumplida."
                  : "La tarea se marca sola cuando entregas lo que elijas. Si no eliges ninguna opción, la marcas tú como cumplida."}
              </p>
            </fieldset>
          </CollapsibleContent>
        </Collapsible>
        {notifyNames.length > 0 && (
          <p className="text-xs text-text-secondary">
            Le avisamos por correo a {notifyNames.length <= 3 ? notifyNames.join(", ") : `${notifyNames.length} startups`}.
          </p>
        )}
        <div aria-live="polite">
          {error && (
            <p role="alert" className="flex items-center gap-1 text-base text-danger">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              {error}
            </p>
          )}
        </div>
      </div>
    </FormDialog>
  );
}
