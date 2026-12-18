import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { FormDialog } from "@/components/FormDialog";
import { LoadingState } from "@/components/LoadingState";
import { ActionLink, Button, Checkbox, SelectField, TextAreaField, TextField } from "@/components/ds";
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
  // El fondo todavía no sabe a qué startups pedir: el grupo muestra "Cargando…" y "Pedir tarea" queda desactivado.
  companiesLoading?: boolean;
  hideTargetPicker?: boolean;
  // Presente = modo edición: precarga el formulario y manda el id real de la tarea. Solo se mandan los
  // campos que cambiaste, así que lo que no tocás queda como estaba.
  task?: EditableTask | null;
  // "Solicitar documento" (Data Room) arranca con "Se completa con un documento" encendido.
  defaultRequiresDoc?: boolean;
  /** Quién crea la tarea: define el texto de ayuda de "Se completa con". Explícita en cada llamador. */
  audience: "startup" | "fund";
};

const TARGETS_ERROR = "Elige al menos una startup.";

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
  companiesLoading = false,
  hideTargetPicker,
  task,
  defaultRequiresDoc,
  audience,
}: Props) {
  const { upsertTask } = useRoadmapCatalogMutations();
  const initial = () => (task ? draftFromTask(task) : emptyDraft({ requiresDoc: defaultRequiresDoc }));
  const [draft, setDraft] = useState<TaskDraft>(initial);
  // Con una sola startup no hay nada que elegir: se preselecciona.
  const defaultTargets = () => (companies && (hideTargetPicker || companies.length === 1) ? companies.map((c) => c.id) : []);
  const [targetIds, setTargetIds] = useState<string[]>(defaultTargets);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // Uno por apertura del diálogo: los reintentos de un mismo alta lo reutilizan para que el servidor no duplique la tarea.
  const requestId = useRef(newClientRequestId());
  useEffect(() => {
    if (open) requestId.current = newClientRequestId();
  }, [open]);

  const picking = !task && !hideTargetPicker && (!!companies || companiesLoading);
  const loadingCompanies = picking && (companiesLoading || !companies);
  const noCompanies = picking && !loadingCompanies && companies?.length === 0;
  const singleCompany = picking && companies?.length === 1;
  const groupRef = useRef<HTMLFieldSetElement>(null);
  const firstTargetRef = useRef<HTMLButtonElement>(null);
  const companyKey = companies?.map((c) => c.id).join(",") ?? "";
  // La lista puede llegar después de abrir el diálogo: si resulta ser una sola, queda elegida.
  useEffect(() => {
    if (open && picking && singleCompany && companies) setTargetIds(companies.map((c) => c.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, picking, singleCompany, companyKey]);

  const resetAndOpenChange = (o: boolean) => {
    if (o) {
      setDraft(initial());
      setTargetIds(defaultTargets());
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
      setError(TARGETS_ERROR);
      // El foco va al primer checkbox y el scroll deja a la vista la leyenda y el comienzo de la lista, aunque el grupo sea más alto que el cuerpo.
      firstTargetRef.current?.focus({ preventScroll: true });
      groupRef.current?.scrollIntoView?.({ block: "start" });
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
      submitLabel={task ? "Guardar cambios" : companies || companiesLoading ? "Pedir tarea" : "Agregar tarea"}
      busy={saving}
      submitDisabled={loadingCompanies || noCompanies}
      error={error}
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
        {picking && (
          <fieldset
            ref={groupRef}
            className="flex min-w-0 flex-col gap-2"
            aria-describedby={error === TARGETS_ERROR ? "task-targets-error" : undefined}
          >
            <legend className="mb-2 text-base font-medium text-text">Startups a las que se la pides</legend>
            {loadingCompanies ? (
              <LoadingState variant="inline" />
            ) : noCompanies || !companies ? (
              <div className="flex flex-col items-start gap-1">
                <p className="text-base text-text-secondary">Todavía no tienes startups conectadas. Conecta startups desde Conexiones.</p>
                <ActionLink asChild>
                  <Link to="/conexiones">Ir a Conexiones</Link>
                </ActionLink>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-text-secondary">
                    {singleCompany ? "Solo les llega a las que elijas ahora." : "Elige al menos una. Solo les llega a las que elijas ahora."}
                  </p>
                  {!singleCompany && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0"
                      onClick={() => setTargetIds(targetIds.length === companies.length ? [] : companies.map((c) => c.id))}
                    >
                      {targetIds.length === companies.length ? "Quitar todas" : "Elegir todas"}
                    </Button>
                  )}
                </div>
                <div className="flex flex-col gap-3 rounded-btn border border-border p-3">
                  {companies.map((c, i) => (
                    <Checkbox
                      key={c.id}
                      ref={i === 0 ? firstTargetRef : undefined}
                      label={c.name}
                      checked={targetIds.includes(c.id)}
                      onCheckedChange={() =>
                        setTargetIds(targetIds.includes(c.id) ? targetIds.filter((x) => x !== c.id) : [...targetIds, c.id])
                      }
                    />
                  ))}
                </div>
              </>
            )}
            {error === TARGETS_ERROR && (
              // Sin role="alert": el aviso que se anuncia es el del pie del diálogo.
              <p id="task-targets-error" className="text-xs text-danger">
                {TARGETS_ERROR}
              </p>
            )}
          </fieldset>
        )}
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
      </div>
    </FormDialog>
  );
}
