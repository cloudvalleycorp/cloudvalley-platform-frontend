import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
      open={open}
      onOpenChange={resetAndOpenChange}
      title={title}
      description={description}
      onSubmit={save}
      submitLabel={task ? "Guardar" : companies ? "Pedir tarea" : "Agregar"}
      busy={saving}
      contentClassName="sm:max-w-lg"
    >
      <FormField label="Título">
        <Input
          autoFocus
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="Ej: Subir cap table actualizada"
        />
      </FormField>
      <FormField label="Descripción" helpText="Opcional. Se ve al abrir el detalle de la tarea.">
        <Textarea
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder="Qué tiene que hacer la startup"
          rows={2}
        />
      </FormField>
      <FormField label="Vence" helpText="Opcional">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            className="w-auto"
            value={draft.due_date}
            onChange={(e) => setDraft({ ...draft, due_date: e.target.value })}
          />
          {task && draft.due_date && (
            <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => setDraft({ ...draft, due_date: "" })}>
              Quitar vencimiento
            </Button>
          )}
        </div>
      </FormField>
      {picking && companies && (
        <FormField label="Startups a las que se la pides">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs text-muted-foreground">Elige al menos una. Solo les llega a las que elijas ahora.</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11 shrink-0"
              onClick={() => setTargetIds(targetIds.length === companies.length ? [] : companies.map((c) => c.id))}
            >
              {targetIds.length === companies.length ? "Quitar todas" : "Elegir todas"}
            </Button>
          </div>
          <div className="max-h-40 overflow-y-auto border border-border rounded-md divide-y divide-border">
            {companies.map((c) => (
              <label key={c.id} className="flex items-center gap-2 px-3 min-h-11 text-sm cursor-pointer">
                <Checkbox
                  checked={targetIds.includes(c.id)}
                  onCheckedChange={() =>
                    setTargetIds(targetIds.includes(c.id) ? targetIds.filter((x) => x !== c.id) : [...targetIds, c.id])
                  }
                />
                {c.name}
              </label>
            ))}
          </div>
        </FormField>
      )}
      <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 -ml-3">
            Más opciones
            <ChevronDown size={14} strokeWidth={1.5} className={`ml-1.5 transition-transform ${moreOpen ? "rotate-180" : ""}`} aria-hidden="true" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 pt-2">
          <FormField label="Prioridad">
            <Select value={draft.criticality} onValueChange={(v: Criticality) => setDraft({ ...draft, criticality: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CRITICALITY_LABELS) as Criticality[]).map((c) => (
                  <SelectItem key={c} value={c}>
                    {CRITICALITY_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Se completa con" helpText="Opcional. Si no eliges nada, la startup la marca como cumplida a mano.">
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer min-h-11">
                <Checkbox checked={draft.requires_doc} onCheckedChange={(c) => setDraft({ ...draft, requires_doc: c === true })} />
                Un documento en el Data Room de la startup
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer min-h-11">
                <Checkbox checked={draft.requires_report} onCheckedChange={(c) => setDraft({ ...draft, requires_report: c === true })} />
                Un reporte creado y compartido con tu fondo
              </label>
            </div>
          </FormField>
        </CollapsibleContent>
      </Collapsible>
      {notifyNames.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Le avisamos por correo a {notifyNames.length <= 3 ? notifyNames.join(", ") : `${notifyNames.length} startups`}.
        </p>
      )}
      <div aria-live="polite">
        {error && (
          <p role="alert" className="text-sm text-destructive-dark">
            {error}
          </p>
        )}
      </div>
    </FormDialog>
  );
}
