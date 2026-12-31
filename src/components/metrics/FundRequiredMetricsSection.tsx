import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SectionCard } from "@/components/SectionCard";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { ActionLink, Button } from "@/components/ds";
import { SkeletonSection } from "@/components/SkeletonSection";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ComplianceStatusPill } from "@/components/investor/ComplianceStatusPill";
import { fetchSuggestedLinks, useMetricRequirementFulfillment } from "@/hooks/useMetricRequirementFulfillment";
import { PERIODICITY_LABELS, joinRequirementParts, requirementUnitLabel, type FundRequiredMetricRow, type SuggestedMetricLinkCandidate } from "@/lib/metricRequirements";
import type { MetricDef } from "@/lib/metrics";
import { AlertCircle, Landmark } from "lucide-react";
import styles from "./FundRequiredMetricsSection.module.css";

type Props = {
  rows: FundRequiredMetricRow[];
  ownMetrics: MetricDef[];
  // is_public por métrica; solo `false` cuenta como oculta por privacidad.
  privacy?: Record<string, boolean>;
  onChanged: () => void;
  // Abre MetricPropertyPanel en modo creación, precargado con este pedido —
  // ver Metrics.tsx (dueño del panel) y useMetricPropertyForm's
  // fulfillsRequirementId/prefill.
  onCreateNew: (requirement: FundRequiredMetricRow) => void;
  // Crear una métrica es del dueño de la startup (el servidor lo exige). Sin esto el miembro no ve "Crear métrica".
  canCreate?: boolean;
};

// Se mezclan visualmente en la misma pantalla de Métricas (arriba del
// catálogo propio, en ambos modos data/manage) — no es una pantalla aparte.
// Cada fila fund_required nunca es una MetricDefinition real (metric_id
// null): acá solo se muestra el pedido + estado + acciones de cumplimiento
// (vincular/desvincular/no aplicable), nunca edición de la definición en sí.
export function FundRequiredMetricsSection({ rows, ownMetrics, privacy = {}, onChanged, onCreateNew, canCreate = true }: Props) {
  const [linking, setLinking] = useState<FundRequiredMetricRow | null>(null);
  const [markingNa, setMarkingNa] = useState<FundRequiredMetricRow | null>(null);
  const [unlinking, setUnlinking] = useState<FundRequiredMetricRow | null>(null);
  const [clearingNa, setClearingNa] = useState<FundRequiredMetricRow | null>(null);
  const [reason, setReason] = useState("");
  const { linkMetric, unlinkMetric, setApplicability, saving } = useMetricRequirementFulfillment(onChanged);

  const metricById = Object.fromEntries(ownMetrics.map((m) => [m.id, m]));

  if (rows.length === 0) return null;

  return (
    <>
      <SectionCard
        title="Requisitos de tus fondos"
        description="Métricas que tus fondos conectados te piden. Tú decides cómo calcularlas con tus propios datos."
        className="mb-8"
      >
        <div className="border border-border rounded-card divide-y divide-border overflow-x-auto">
          {rows.map((r) => {
            const linkedMetric = r.linked_own_metric_id ? metricById[r.linked_own_metric_id] : null;
            return (
              <div key={r.requirement_id} className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-medium text-text break-words min-w-0">{r.name}</span>
                    <span className="inline-flex items-center gap-1 text-xs text-text-secondary">
                      <Landmark className={styles.sourceIcon} aria-hidden="true" />
                      {r.source_fund_name}
                    </span>
                    {r.compliance_status !== "not_required_then" && <ComplianceStatusPill status={r.compliance_status} />}
                  </div>
                  <p className="text-xs text-text-secondary mt-1 break-words">
                    {joinRequirementParts([
                      requirementUnitLabel(r.unit, r.value_type),
                      PERIODICITY_LABELS[r.periodicity],
                      r.description,
                      linkedMetric ? `Vinculada a "${linkedMetric.name}"` : "",
                    ])}
                  </p>
                  {linkedMetric && (
                    // D96: vincular es el consentimiento para que el fondo vea el valor. Se dice sin vueltas.
                    <p className="text-xs text-text-secondary mt-1 break-words">
                      {r.source_fund_name} va a ver el valor en vivo de esta métrica, de todos los períodos, hasta que se desvincule.
                      {privacy[linkedMetric.id] === false && " La métrica está oculta por privacidad: no se le muestra al fondo mientras esté oculta."}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {r.compliance_status === "not_applicable" ? (
                    <Button variant="ghost" size="sm" onClick={() => setClearingNa(r)}>
                      Revertir "no aplicable"
                    </Button>
                  ) : linkedMetric ? (
                    <Button variant="ghost" size="sm" onClick={() => setUnlinking(r)}>
                      Desvincular
                    </Button>
                  ) : (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => setLinking(r)}>
                        Vincular métrica
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setMarkingNa(r)}>
                        Marcar como no aplica
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <LinkMetricDialog
        requirement={linking}
        ownMetrics={ownMetrics}
        canCreate={canCreate}
        onOpenChange={(o) => !o && setLinking(null)}
        onConfirm={async (metricId) => {
          if (!linking) return;
          const ok = await linkMetric(linking.requirement_id, metricId);
          if (ok) setLinking(null);
        }}
        onCreateNew={() => {
          if (!linking) return;
          onCreateNew(linking);
          setLinking(null);
        }}
        busy={saving}
      />

      <FormDialog
        size="narrow"
        open={!!markingNa}
        onOpenChange={(o) => !o && setMarkingNa(null)}
        title={`Marcar "${markingNa?.name ?? ""}" como no aplicable`}
        description="Se lo comunica al fondo de inmediato, sin que tenga que aprobarlo, pero necesita un motivo."
        onSubmit={async () => {
          if (!markingNa || !reason.trim()) return;
          const ok = await setApplicability(markingNa.requirement_id, "not_applicable", reason.trim());
          if (ok) {
            setMarkingNa(null);
            setReason("");
          }
        }}
        submitLabel="Marcar como no aplicable"
        busy={saving}
      >
        <FormField label="Motivo">
          <Textarea
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej: no aplica a nuestro modelo de negocio"
            rows={3}
          />
        </FormField>
      </FormDialog>

      <ConfirmationDialog
        open={!!unlinking}
        onOpenChange={(o) => !o && setUnlinking(null)}
        title="¿Desvincular esta métrica?"
        description="El fondo deja de ver el valor de esta métrica y el requisito vuelve a quedar sin cumplir. La métrica propia no se modifica."
        confirmLabel="Desvincular"
        onConfirm={async () => {
          if (!unlinking) return;
          const ok = await unlinkMetric(unlinking.requirement_id);
          if (ok) setUnlinking(null);
        }}
        busy={saving}
      />

      <ConfirmationDialog
        open={!!clearingNa}
        onOpenChange={(o) => !o && setClearingNa(null)}
        title="¿Volver a activar este requisito?"
        description="Deja de estar marcado como no aplicable. Vuelve a contar como pendiente hasta que lo vincules."
        confirmLabel="Reactivar"
        onConfirm={async () => {
          if (!clearingNa) return;
          const ok = await setApplicability(clearingNa.requirement_id, "clear");
          if (ok) setClearingNa(null);
        }}
        busy={saving}
      />
    </>
  );
}

function LinkMetricDialog({
  requirement,
  ownMetrics,
  onOpenChange,
  onConfirm,
  onCreateNew,
  canCreate,
  busy,
}: {
  requirement: FundRequiredMetricRow | null;
  ownMetrics: MetricDef[];
  onOpenChange: (open: boolean) => void;
  onConfirm: (metricId: string) => void;
  onCreateNew: () => void;
  canCreate: boolean;
  busy: boolean;
}) {
  const [candidates, setCandidates] = useState<SuggestedMetricLinkCandidate[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "error" | "ready">("loading");
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState("");
  const [showOthers, setShowOthers] = useState(false);
  const othersTriggerRef = useRef<HTMLButtonElement>(null);
  const othersId = useId();
  const contentRef = useRef<HTMLDivElement>(null);

  // El foco inicial va al diálogo mismo y no al pie (Cancelar), que es el primer control del DOM.
  // Cuando termina la carga pasa al primer control del contenido, en el orden visual.
  const focusDialogOnOpen = (event: Event) => {
    event.preventDefault();
    (event.currentTarget as HTMLElement | null)?.focus();
  };
  useEffect(() => {
    if (loadState !== "ready") return;
    const active = document.activeElement;
    if (active && active !== document.body && active.getAttribute("role") !== "dialog") return;
    contentRef.current?.querySelector<HTMLElement>('[role="radio"], button, [role="combobox"]')?.focus();
  }, [loadState]);

  // Al pedir "Ver otras de tus métricas" el selector aparece y recibe el foco.
  useEffect(() => {
    if (showOthers) othersTriggerRef.current?.focus();
  }, [showOthers]);

  useEffect(() => {
    setSelected("");
    setShowOthers(false);
    if (!requirement) {
      setCandidates([]);
      return;
    }
    // Una respuesta de un pedido anterior no pisa a la del pedido actual.
    let cancelled = false;
    setCandidates([]);
    setLoadState("loading");
    fetchSuggestedLinks(requirement.requirement_id)
      .then((list) => {
        if (cancelled) return;
        setCandidates(list);
        setLoadState("ready");
      })
      .catch(() => {
        if (!cancelled) setLoadState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [requirement, attempt]);

  // Otras métricas del mismo tipo que el pedido, sin repetir las sugeridas.
  const others = useMemo(() => {
    if (!requirement) return [];
    const suggestedIds = new Set(candidates.map((c) => c.metric_id));
    // El servidor rechaza con 400 una métrica de otra periodicidad y trata la que no trae
    // periodicity (las estándar) como mensual: el cliente aplica la misma regla.
    return ownMetrics.filter(
      (m) =>
        m.value_type === requirement.value_type &&
        !suggestedIds.has(m.id) &&
        (m.periodicity ?? "monthly") === requirement.periodicity,
    );
  }, [requirement, ownMetrics, candidates]);

  const ownMetricById = useMemo(() => Object.fromEntries(ownMetrics.map((m) => [m.id, m])), [ownMetrics]);

  const noCandidates = loadState === "ready" && candidates.length === 0 && others.length === 0;
  const selectedSuggested = candidates.some((c) => c.metric_id === selected) ? selected : "";
  const selectedOther = others.some((m) => m.id === selected) ? selected : "";

  return (
    <FormDialog
      size="regular"
      open={!!requirement}
      onOpenChange={onOpenChange}
      title={`Vincular una métrica para "${requirement?.name ?? ""}"`}
      description="El fondo va a ver el valor en vivo de esta métrica, de todos los períodos, hasta que se desvincule. Nunca ve la fórmula. Si la métrica se oculta por privacidad, no se le muestra mientras esté oculta."
      onSubmit={() => selected && onConfirm(selected)}
      submitLabel="Vincular"
      busy={busy}
      submitDisabled={!selected}
      onOpenAutoFocus={focusDialogOnOpen}
    >
      <div className={`space-y-3 ${styles.choiceList}`} ref={contentRef}>
        {loadState === "loading" ? (
          <SkeletonSection rows={3} columns={1} label="Buscando métricas parecidas" />
        ) : loadState === "error" ? (
          <div className="space-y-2">
            <p role="alert" className="flex items-center gap-1 text-xs text-danger">
              <AlertCircle className={styles.errorIcon} aria-hidden="true" />
              No pudimos cargar las métricas sugeridas. Prueba de nuevo.
            </p>
            <Button variant="ghost" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Reintentar
            </Button>
          </div>
        ) : (
          <>
            {candidates.length > 0 && (
              <FormField label="Sugeridas">
                <RadioGroup value={selectedSuggested} onValueChange={setSelected} aria-label="Sugeridas">
                  {candidates.map((c) => {
                    const itemId = `${othersId}-${c.metric_id}`;
                    const desc = ownMetricById[c.metric_id]?.description;
                    return (
                      <label
                        key={c.metric_id}
                        htmlFor={itemId}
                        className={`flex ${styles.choiceCard} cursor-pointer items-start gap-2 rounded-btn border border-border-control bg-bg px-3 py-2 text-base hover:border-border-strong has-[[data-state=checked]]:border-text has-[:focus-visible]:shadow-focus`}
                      >
                        <RadioGroupItem id={itemId} value={c.metric_id} className="mt-1 shrink-0" />
                        <span>
                          <span className="block text-text">{c.name}</span>
                          {desc ? <span className="block text-xs text-text-secondary">{desc}</span> : null}
                        </span>
                      </label>
                    );
                  })}
                </RadioGroup>
              </FormField>
            )}
            {others.length > 0 &&
              (showOthers ? (
                <FormField label="Otras de tus métricas" htmlFor={`${othersId}-otras`} helpText="Solo se muestran las del mismo tipo y período que el pedido.">
                  <Select value={selectedOther} onValueChange={setSelected}>
                    <SelectTrigger id={`${othersId}-otras`} ref={othersTriggerRef}>
                      <SelectValue placeholder="Elige una métrica" />
                    </SelectTrigger>
                    <SelectContent>
                      {others.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
              ) : (
                <ActionLink asChild>
                  <button type="button" onClick={() => setShowOthers(true)}>
                    Ver otras de tus métricas
                  </button>
                </ActionLink>
              ))}
            {noCandidates && (
              <p className="text-xs text-text-secondary">No tienes una métrica que sirva para este pedido.</p>
            )}
          </>
        )}
        {/* Dentro del área reservada, junto a las opciones: no queda suelto al pie con un hueco encima. */}
        <div className="space-y-2">
          {!canCreate && !noCandidates && loadState === "ready" && (
            <p className="text-xs text-text-secondary">Si falta una métrica, pídele al dueño de tu startup que la cree.</p>
          )}
          {canCreate && (
            <Button variant={noCandidates ? "secondary" : "ghost"} size="sm" onClick={onCreateNew}>
              Crear métrica
            </Button>
          )}
          {loadState === "ready" ? (
            !selected && (
              <p id={`${othersId}-vincular`} className="text-xs text-text-secondary">
                {noCandidates ? (canCreate ? "Crea una métrica para poder vincularla a este pedido." : "Si falta una métrica, pídele al dueño de tu startup que la cree.") : "Elige una métrica para habilitar Vincular."}
              </p>
            )
          ) : (
            // Reserva la línea de ayuda mientras carga: al llegar las opciones el diálogo no cambia de alto.
            <p aria-hidden="true" className="invisible text-xs">&nbsp;</p>
          )}
        </div>
      </div>
    </FormDialog>
  );
}
