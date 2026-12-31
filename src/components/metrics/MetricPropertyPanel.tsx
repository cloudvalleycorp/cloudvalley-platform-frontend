import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ChevronDown, Link2, Sparkles, Trash2 } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { ActionLink, Button } from "@/components/ds";
import iconStyles from "@/styles/icon.module.css";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { FormField } from "@/components/FormField";
import { FormActions } from "@/components/FormActions";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { PropertyField, type PropertyFieldDef } from "@/components/metrics/PropertyField";
import { ClosedListField } from "@/components/metrics/ClosedListField";
import { MetricReadSummary } from "@/components/metrics/MetricReadSummary";
import { usageOf, usageSentence } from "@/lib/metricUsage";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";
import { QueryBuilder } from "@/components/metrics/query-builder/QueryBuilder";
import { SimpleSourceList, flattenSimpleSources } from "@/components/metrics/query-builder/SimpleSourceList";
import { SHEETS_VISIBLE } from "@/lib/features";
import { useOpenAssistant } from "@/contexts/AssistantContext";
import { type MetricDef, type RawField, sourceLabel, sourceSettingsPath } from "@/lib/metrics";
import { blankAggregationNode, blankMetricRefNode } from "@/lib/querySpec";
import { cn } from "@/lib/utils";
import { useMetricPropertyForm, type Draft } from "@/hooks/useMetricPropertyForm";

type Props = {
  metric: MetricDef | null; // null = creando una nueva
  creating: boolean;
  open: boolean;
  isOwner: boolean;
  companyId: string | null;
  allMetrics: MetricDef[];
  categories: { id: string; label: string }[];
  inputKeySuggestions: string[];
  defaultCategory: string;
  // Campos crudos de integraciones disponibles, para los pickers del query
  // builder ("Campo" en un nodo de agregación).
  rawFields?: RawField[];
  privacy: Record<string, boolean>;
  onTogglePrivacy: (metricId: string, next: boolean) => Promise<void>;
  onClose: () => void;
  onSaved: (id: string, isNew: boolean) => void;
  onDeleted: () => void;
  // "Crear métrica para cumplir esto" (ver FundRequiredMetricsSection): el
  // panel se abre en modo creación con el pedido del fondo ya cargado, y al
  // guardar crea y vincula en un solo paso (fulfills_requirement_id).
  fulfillsRequirementId?: string | null;
  prefill?: Partial<Draft>;
  // Pedidos de fondos de la startup: con ellos se dice dónde se usa la métrica. Sin ellos esa parte se omite.
  fundRequired?: FundRequiredMetricRow[];
};

// El panel lateral estilo AppSheet: secciones agrupadas en un Accordion.
// General/Tipo se arman a partir de un array de PropertyFieldDef (agregar un
// campo ahí no requiere tocar este componente). Fuente de datos/Fórmula/
// Configuración quedan afuera de ese array a propósito — no son "un campo
// más": Fuente de datos es puro estado derivado + link (nunca editable acá,
// ver el plan), Fórmula es el componente FormulaField completo, y
// Configuración persiste por un endpoint aparte (update-metric-privacy, no
// upsert-metric-definition), no por el botón Guardar de este panel.
// Form state, draft-formula preview data, and save/delete mutations all live
// in useMetricPropertyForm — this component only renders.
export function MetricPropertyPanel({
  metric,
  creating,
  open,
  isOwner,
  companyId,
  allMetrics,
  categories,
  inputKeySuggestions,
  defaultCategory,
  rawFields = [],
  privacy,
  onTogglePrivacy,
  onClose,
  onSaved,
  onDeleted,
  fulfillsRequirementId = null,
  prefill,
  fundRequired,
}: Props) {
  // El Asistente vive solo en el header desde 2026-09-06 — esto abre ESE
  // panel con el draft actual (sin guardar) como contexto extra, en vez de
  // mantener un panel propio acá (ver AssistantContext.tsx).
  const openAssistant = useOpenAssistant();
  // El panel es modal: al abrir el Asistente se cierra y el foco debe quedar en el Asistente, no volver al botón que abrió el panel.
  const askedAssistant = useRef(false);

  const [confirmAsk, setConfirmAsk] = useState(false);
  const {
    draft,
    isDirty,
    setField,
    setQuery,
    saving,
    confirmDelete,
    setConfirmDelete,
    deleteRecordsToo,
    setDeleteRecordsToo,
    deleting,
    handleSave,
    confirmDeleteMetric,
    pendingDuplicate,
    dismissPendingDuplicate,
    confirmCreateDuplicate,
  } = useMetricPropertyForm({
    metric,
    creating,
    companyId,
    allMetrics,
    categories,
    defaultCategory,
    onSaved,
    onDeleted,
    fulfillsRequirementId,
    prefill,
  });

  // Crear/editar/eliminar métricas es para todo el equipo (cualquiera que
  // llega a esta pantalla ya es miembro de la startup) — solo la visibilidad
  // ante inversores (Configuración, más abajo) queda exclusiva de owners,
  // ver conversación sobre SEC-1.
  const allInputDefs = useMemo(() => allMetrics.filter((m) => m.metric_type === "input"), [allMetrics]);
  const allCalcDefs = useMemo(() => allMetrics.filter((m) => m.metric_type === "calculated"), [allMetrics]);
  const reusableCalcDefs = useMemo(
    () => allCalcDefs.filter((m) => m.id !== metric?.id),
    [allCalcDefs, metric?.id]
  );
  // metric_ref referencia cualquier métrica (input o calculada) por su
  // metric_id — a diferencia del viejo formula_expression, donde un campo
  // input se usaba por su input_key suelto en el texto.
  const metricOptions = useMemo(
    () => [...reusableCalcDefs, ...allInputDefs].map((m) => ({ id: m.id, name: m.name, unit: m.unit })),
    [reusableCalcDefs, allInputDefs]
  );

  // Vista simple (lista plana de fuentes) vs. editor avanzado (árbol crudo,
  // filtros, ventana, otra métrica referenciada) — null cuando la query
  // actual no es representable como lista simple, ver flattenSimpleSources.
  const simpleLeaves = useMemo(() => flattenSimpleSources(draft.query), [draft.query]);
  const [advancedMode, setAdvancedMode] = useState(false);
  // 'Opciones avanzadas' (Tipo, Consulta, Configuración) arranca cerrado: lo primero es nombre, descripción, unidad y valor.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  useEffect(() => {
    setAdvancedMode(false);
    setAdvancedOpen(false);
  }, [metric?.id, creating]);

  // Categoría y Unidad son listas cerradas con "Crear nueva": un texto libre creaba una categoría o una
  // unidad distinta con cada error de tipeo (D49).
  const nameField: PropertyFieldDef = { key: "name", label: "Nombre", type: "text", placeholder: "Ej: Revenue por empleado" };
  const otherGeneralFields: PropertyFieldDef[] = [
    { key: "description", label: "Descripción", type: "textarea", placeholder: "Qué es esta métrica" },
    { key: "why_it_matters", label: "Por qué importa", type: "textarea", placeholder: "Opcional: por qué vale la pena mirar esta métrica" },
  ];
  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.label }));
  const unitOptions = Array.from(new Set(allMetrics.map((m) => m.unit).filter((u): u is string => !!u)))
    .sort((x, y) => x.localeCompare(y, "es"))
    .map((u) => ({ value: u, label: u }));

  const typeFields: PropertyFieldDef[] = [
    {
      key: "metric_type",
      label: "Tipo",
      type: "select",
      options: [
        { value: "calculated", label: "Calculada (fórmula)" },
        { value: "input", label: "Dato que cargas cada mes" },
      ],
    },
    ...(draft.metric_type === "input"
      ? ([
          {
            key: "input_key",
            label: "Campo",
            type: "text",
            placeholder: "Ej: clientes_nuevos",
            helpText: "El dato crudo que se carga cada mes. Puedes reusar uno existente o escribir uno nuevo.",
            datalistOptions: inputKeySuggestions,
          },
        ] as PropertyFieldDef[])
      : []),
    // Antes solo se pedía para "Dato crudo" (define el formulario de carga
    // mensual) — ahora se pide siempre: una calculada también lo necesita
    // para poder vincularse a un requisito de fondo (el backend valida que
    // coincida, ver useMetricPropertyForm.handleSave).
    {
      key: "value_type",
      label: "Tipo de valor",
      type: "select",
      options: [
        { value: "money", label: "Moneda" },
        { value: "count", label: "Entero" },
        { value: "percentage", label: "Porcentaje" },
        { value: "text", label: "Texto" },
      ],
      helpText:
        draft.metric_type === "input"
          ? "Define el formulario de carga que se ve todos los meses."
          : "Necesario para que esta métrica pueda vincularse a un requisito de un fondo.",
    },
    // Contrato ampliado 2026-08-30 (Metrics AI-native) — metadata pura, no
    // cambia cómo se evalúa la métrica. currency solo tiene sentido para
    // value_type="money" (backend rechaza mezclar monedas distintas en una
    // misma calculada, ver useMetricPropertyForm.ts).
    ...(draft.value_type === "money"
      ? ([
          {
            key: "currency",
            label: "Moneda",
            type: "text",
            placeholder: "USD, ARS, EUR…",
            helpText: "Código ISO de 3 letras. Déjalo vacío si no aplica.",
          },
        ] as PropertyFieldDef[])
      : []),
  ];

  const syncedFrom = metric ? sourceLabel(metric.source) : null;
  const settingsPath = metric ? sourceSettingsPath(metric.source, metric.source_connection_id) : null;
  const isPublic = metric ? (privacy[metric.id] ?? true) : true;

  // Cambiar la definición de una métrica (crear, editar, eliminar) es solo de quien administra la startup: el servidor
  // lo exige (upsert-metric-definition y delete-metric-definition: admin o dueño). Los permisos del miembro
  // (edit_values, publish) son de cargar valores, no de la definición. Aquí solo se evita ofrecer un botón que daría 403.
  const readOnly = !isOwner && !creating;
  const categoryLabelOf = categoryOptions.find((o) => o.value === draft.category)?.label ?? draft.category;

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    toast.success("Enlace copiado");
  };

  // El panel es modal: preguntar lo cierra. El borrador viaja al Asistente como contexto; los cambios no se guardan.
  const askAssistant = () => {
    askedAssistant.current = true;
    openAssistant({
      metricFields: {
        metric_id: metric?.id,
        name: draft.name,
        category: draft.category,
        metric_type: draft.metric_type,
        input_key: draft.input_key,
        value_type: draft.value_type,
        ...(draft.query ? { query: draft.query } : {}),
        unit: draft.unit,
        description: draft.description,
        why_it_matters: draft.why_it_matters,
      },
    });
    onClose();
  };

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
        <SheetContent
          className="w-full sm:max-w-surface-xl p-0 flex flex-col gap-0"
          onCloseAutoFocus={(e) => {
            if (askedAssistant.current) {
              askedAssistant.current = false;
              e.preventDefault();
            }
          }}
        >
          {/* pr-12 reserva el lugar de la X de cierre (absoluta, arriba a la derecha); en móvil las acciones pasan a una segunda fila. */}
          <SheetHeader className="pl-6 pr-12 pt-6 pb-4 border-b border-border shrink-0 text-left">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <SheetTitle className="min-w-0 break-words">{creating ? "Agregar métrica" : metric?.name}</SheetTitle>
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => (isDirty ? setConfirmAsk(true) : askAssistant())}
                >
                  <Sparkles className={iconStyles.icon} aria-hidden="true" /> Preguntar al Asistente
                </Button>
                {metric && (
                  <Button variant="ghost" size="sm" onClick={copyLink} aria-label="Copiar enlace a esta métrica">
                    <Link2 className={iconStyles.icon} aria-hidden="true" /> Copiar enlace
                  </Button>
                )}
              </div>
            </div>
            <SheetDescription>
              {readOnly
                ? (
                    <>
                      Solo el dueño de la startup puede cambiar esta métrica. Si algo no está bien, pídeselo.
                      {draft.metric_type === "input" && !syncedFrom && (
                        <>
                          {" "}Tú puedes cargar sus valores desde{" "}
                          <ActionLink asChild>
                            <Link to={`/metrics?tab=explorer&load=${encodeURIComponent(metric?.id ?? "")}`}>Valores</Link>
                          </ActionLink>
                          .
                        </>
                      )}
                    </>
                  )
                : fulfillsRequirementId
                ? "Al guardar, esta métrica queda vinculada automáticamente al pedido del fondo. El fondo solo va a ver el valor, nunca esta fórmula."
                : creating
                  ? "Se agrega solo para tu startup, no afecta a las demás."
                  : "Los cambios aplican solo para tu startup."}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-6">
            {/* Primero se lee (cómo se calcula, dónde se usa) y después se edita. */}
            {metric && !creating && (
              <div className="pt-4 pb-2">
                <MetricReadSummary metric={metric} allMetrics={allMetrics} fundRequired={fundRequired} />
              </div>
            )}
            {/* key fuerza a remontar el accordion al cambiar de métrica —
                sin esto defaultValue solo se lee una vez y "Fuente de
                datos" quedaría colapsada al abrir la segunda métrica
                aunque sí correspondiera expandirla (mismo tipo de bug que
                seedKey en useMetricPropertyForm.ts, ver ese comentario). */}
            {readOnly ? (
              <dl className="space-y-4 py-4 text-base">
                {draft.description && (
                  <div>
                    <dt className="mb-1 text-xs text-text-secondary">Descripción</dt>
                    <dd>{draft.description}</dd>
                  </div>
                )}
                {draft.why_it_matters && (
                  <div>
                    <dt className="mb-1 text-xs text-text-secondary">Por qué importa</dt>
                    <dd>{draft.why_it_matters}</dd>
                  </div>
                )}
                <div>
                  <dt className="mb-1 text-xs text-text-secondary">Tipo</dt>
                  <dd>{draft.metric_type === "input" ? "Dato que cargas cada mes" : "Calculada"}</dd>
                </div>
                {draft.unit && (
                  <div>
                    <dt className="mb-1 text-xs text-text-secondary">Unidad</dt>
                    <dd>
                      {draft.unit}
                      {draft.value_type === "money" && draft.currency ? ` · Moneda: ${draft.currency}` : ""}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="mb-1 text-xs text-text-secondary">Categoría</dt>
                  <dd>{categoryLabelOf}</dd>
                </div>
                {metric && (
                  <div>
                    <dt className="mb-1 text-xs text-text-secondary">Visibilidad</dt>
                    <dd>
                      {isPublic
                        ? "Los fondos pueden verla si se incluye en un reporte compartido o se vincula a un pedido."
                        : "Esta métrica está oculta para los fondos."}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
            <Accordion
              key={metric?.id ?? "new"}
              type="multiple"
              defaultValue={draft.metric_type === "input" && !syncedFrom ? ["general", "fuente"] : ["general"]}
            >
              <AccordionItem value="general">
                <AccordionTrigger>General</AccordionTrigger>
                <AccordionContent className="space-y-4">
                  <>
                  <PropertyField field={nameField} value={draft.name} onChange={setField} />
                  <ClosedListField
                    label="Categoría"
                    value={draft.category}
                    options={categoryOptions}
                    onChange={(v) => setField("category", v)}
                    newPlaceholder="Ej: operaciones"
                    helpText="Dónde aparece la métrica. Si creas una nueva, se agrega una solapa."
                  />
                  <ClosedListField
                    label="Unidad"
                    value={draft.unit}
                    options={unitOptions}
                    onChange={(v) => setField("unit", v)}
                    newPlaceholder="Ej: USD, %, meses"
                  />
                  {otherGeneralFields.map((f) => (
                    <PropertyField
                      key={f.key}
                      field={f}
                      value={draft[f.key as keyof Draft] as string}
                      onChange={setField}
                    />
                  ))}
                  </>
                </AccordionContent>
              </AccordionItem>

              {draft.metric_type === "input" && (
                <AccordionItem value="fuente">
                  <AccordionTrigger>Fuente de datos</AccordionTrigger>
                  <AccordionContent>
                    {/* Siempre de solo lectura acá — una integración conecta datos,
                        nunca se configura desde la métrica (ver el plan). */}
                    <FormField label="Origen">
                      {!syncedFrom ? (
                        <>
                          <p className="text-base">Se carga a mano.</p>
                          {SHEETS_VISIBLE && (
                          <>
                          <p className="text-xs text-text-secondary mt-2">
                            No se puede reasignar esta carga a una integración desde aquí, pero sí puedes hacer que
                            este número salga de una fuente ya conectada: cambia el Tipo a "Calculada" y elige el
                            campo desde el selector, sin escribir nada a mano.
                          </p>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="mt-2"
                            onClick={() => {
                              setField("metric_type", "calculated");
                              setAdvancedOpen(true);
                            }}
                          >
                            Cambiar a Calculada y elegir la fuente
                          </Button>
                          </>
                          )}
                        </>
                      ) : settingsPath && SHEETS_VISIBLE ? (
                        <a href={settingsPath} className="text-base text-text hover:underline">
                          Se sincroniza desde {syncedFrom} → ver conexión
                        </a>
                      ) : (
                        <p className="text-base">{SHEETS_VISIBLE ? "Se sincroniza desde" : "Viene de la planilla"} {syncedFrom}.</p>
                      )}
                    </FormField>
                  </AccordionContent>
                </AccordionItem>
              )}

            </Accordion>
            )}

            {!readOnly && (
            <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen} className="mt-4">
              <CollapsibleTrigger className="hit-target flex min-h-btn-lg w-full items-center justify-between text-left text-base font-medium text-text-secondary hover:text-text focus-visible:outline-none focus-visible:shadow-focus">
                Opciones avanzadas
                <ChevronDown size={14} aria-hidden="true" className={cn("transition-transform", advancedOpen && "rotate-180")} />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <Accordion key={metric?.id ?? "new"} type="multiple" defaultValue={["tipo"]}>
              <AccordionItem value="tipo">
                <AccordionTrigger>Tipo</AccordionTrigger>
                <AccordionContent className="space-y-4">
                  {typeFields.map((f) => (
                    <PropertyField
                      key={f.key}
                      field={f}
                      value={draft[f.key as keyof Draft] as string}
                      onChange={setField}
                    />
                  ))}
                </AccordionContent>
              </AccordionItem>

              {draft.metric_type === "calculated" && (
                <AccordionItem value="formula">
                  <AccordionTrigger>Consulta</AccordionTrigger>
                  <AccordionContent>
                    {!draft.query && draft.legacyFormulaExpression ? (
                      <div className="space-y-3">
                        <div className="rounded-btn border border-border bg-surface-sidebar p-3">
                          <p className="text-xs text-text-secondary mb-1">
                            Fórmula anterior, de solo lectura: ya no se puede seguir editando en este formato.
                          </p>
                          <code className="block tabular-nums text-xs break-all">{draft.legacyFormulaExpression}</code>
                        </div>
                        <Button type="button" variant="secondary" size="sm" onClick={() => setQuery(SHEETS_VISIBLE ? blankAggregationNode() : blankMetricRefNode())}>
                          Reconstruir con el editor de consultas
                        </Button>
                        <p className="text-xs text-text-secondary">
                          No se convierte automáticamente: hay que reconstruirla desde cero.
                        </p>
                      </div>
                    ) : simpleLeaves && !advancedMode && (SHEETS_VISIBLE || simpleLeaves.length > 0) ? (
                      <SimpleSourceList
                        leaves={simpleLeaves}
                        onChange={setQuery}
                        rawFields={rawFields}
                        onSwitchToAdvanced={() => setAdvancedMode(true)}
                      />
                    ) : (
                      <div className="space-y-2">
                        {simpleLeaves && (SHEETS_VISIBLE || simpleLeaves.length > 0) && (
                          <button
                            type="button"
                            onClick={() => setAdvancedMode(false)}
                            className="text-xs text-text-secondary underline underline-offset-2 hover:text-text"
                          >
                            ← Volver a la vista simple
                          </button>
                        )}
                        <QueryBuilder value={draft.query} onChange={setQuery} rawFields={rawFields} metricOptions={metricOptions} />
                      </div>
                    )}
                  </AccordionContent>
                </AccordionItem>
              )}

              {metric && (
                <AccordionItem value="config">
                  <AccordionTrigger>Configuración</AccordionTrigger>
                  <AccordionContent>
                    {isOwner ? (
                      <div>
                      <label className="flex items-start gap-2 text-base cursor-pointer">
                        <Checkbox
                          checked={isPublic}
                          onCheckedChange={(c) => onTogglePrivacy(metric.id, c === true)}
                          className="mt-1"
                        />
                        <span>Visible para los fondos conectados</span>
                      </label>
                      <p className="text-xs text-text-secondary mt-1">Este cambio se aplica al instante: no depende de Guardar ni se deshace con Cancelar.</p>
                      </div>
                    ) : (
                      <FormField label="Visible para los fondos conectados">
                        <p className="text-base">{isPublic ? "Sí" : "No"}</p>
                        <p className="text-xs text-text-secondary mt-1">Solo el dueño de la startup puede cambiar esto.</p>
                      </FormField>
                    )}
                  </AccordionContent>
                </AccordionItem>
              )}
                </Accordion>
              </CollapsibleContent>
            </Collapsible>
            )}

            {metric && !readOnly && (
              <div className="mt-6 border-t border-border pt-4 pb-6">
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => {
                    setDeleteRecordsToo(false);
                    setConfirmDelete(true);
                  }}
                >
                  Eliminar métrica
                </Button>
              </div>
            )}
          </div>

          <div className="px-4 sm:px-6 py-4 border-t border-border shrink-0">
            {readOnly ? (
              <div className="flex justify-end">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cerrar
                </Button>
              </div>
            ) : (
              <FormActions
                className="flex-wrap justify-end"
                onCancel={onClose}
                onSubmit={handleSave}
                submitLabel={creating ? "Agregar" : "Guardar"}
                busy={saving}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmationDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Eliminar ${metric?.name ?? "métrica"}`}
        description={
          <div className="space-y-3">
            <p>
              Se elimina esta métrica para tu startup.{" "}
              {metric?.metric_type === "input"
                ? "Los valores que ya has cargado quedan guardados pero dejan de mostrarse, salvo que elijas borrarlos también abajo."
                : "Como es una métrica calculada, no tiene valores propios que borrar."}
            </p>
            {metric && fundRequired && <p>{usageSentence(usageOf(metric, allMetrics, fundRequired))}</p>}
            {metric?.metric_type === "input" && (
              <label className="flex items-start gap-2 text-base cursor-pointer">
                <Checkbox
                  checked={deleteRecordsToo}
                  onCheckedChange={(c) => setDeleteRecordsToo(c === true)}
                  className="mt-1"
                />
                <span>Eliminar también los valores ya cargados para este campo. Esta acción no se puede deshacer.</span>
              </label>
            )}
          </div>
        }
        confirmLabel="Eliminar"
        variant="destructive"
        busy={deleting}
        onConfirm={confirmDeleteMetric}
      />

      <ConfirmationDialog
        open={confirmAsk}
        onOpenChange={setConfirmAsk}
        title="Tienes cambios sin guardar"
        description="Para preguntar al Asistente se cierra esta métrica y se pierden los cambios."
        cancelLabel="Seguir editando"
        confirmLabel="Descartar y preguntar"
        // El foco ya fue al Asistente: no lo devuelve al botón del editor (en animación de salida), la hoja reinicia la marca.
        onCloseAutoFocus={(e) => {
          if (askedAssistant.current) e.preventDefault();
        }}
        onConfirm={() => {
          setConfirmAsk(false);
          askAssistant();
        }}
      />

      <ConfirmationDialog
        open={!!pendingDuplicate}
        onOpenChange={(o) => !o && dismissPendingDuplicate()}
        title="Ya existe una métrica parecida"
        description={
          pendingDuplicate && (
            <div className="space-y-2">
              <p>{pendingDuplicate.message}</p>
              <Link
                to={`/metrics/${pendingDuplicate.existingMetricId}`}
                className="text-base text-text hover:underline inline-block"
              >
                Ver la métrica existente
              </Link>
            </div>
          )
        }
        confirmLabel="Crear de todas formas"
        busy={saving}
        onConfirm={confirmCreateDuplicate}
      />

    </>
  );
}
