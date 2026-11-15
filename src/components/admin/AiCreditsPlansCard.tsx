import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { SectionCard } from "@/components/SectionCard";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { PLAN_LABELS, REASON_MAX, fetchPlanDefinitions, postManagePlans, type PlanTier } from "@/lib/plans";
import { REASON_HELP, buildPlanDefinitionPayload, parseCredits, validateCreditsAndReason } from "@/lib/planForms";

/** "Sin definir" cuando el plan no tiene tope cargado. Un tope de 0 es 0 y se dice. */
export function creditsText(value: number | null | undefined): string {
  if (value === null || value === undefined) return "Sin definir";
  return value === 0 ? "0 (sin consultas de IA)" : `${value.toLocaleString("es-AR")} consultas por mes`;
}

/**
 * Tope mensual de IA por plan (Basic y Premium), solo admin (D99). Vista de los valores vigentes y edición con motivo obligatorio.
 * Un plan sin tope cargado no habilita la IA: el servidor responde "no configurado".
 */
export function AiCreditsPlansCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["admin-plan-definitions"], queryFn: fetchPlanDefinitions, retry: retryUnlessClientError });
  const [editing, setEditing] = useState<PlanTier | null>(null);

  return (
    <SectionCard
      padding="sm"
      title="Tope mensual de IA por plan"
      description="Cantidad de consultas de IA que tiene cada startup por mes según su plan. Se renueva el día 1. Una excepción por empresa y el tope de cada fondo se cargan en sus fichas."
      className="mb-6"
    >
      {query.isLoading ? (
        <LoadingCard lines={2} />
      ) : query.isError || !query.data ? (
        <LoadError what="el tope de IA de los planes" status={errorStatus(query.error)} onRetry={() => void query.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : (
        <>
          <ul className="divide-y divide-border" aria-label="Tope mensual de IA por plan">
            {(["basic", "premium"] as PlanTier[]).map((p) => {
              const value = query.data[p]?.ai_credits_monthly ?? null;
              return (
                <li key={p} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{PLAN_LABELS[p]}</p>
                    <p className="text-sm text-muted-foreground">{creditsText(value)}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setEditing(p)} aria-label={`Editar el tope de IA del plan ${PLAN_LABELS[p]}`}>
                    <Pencil size={14} aria-hidden="true" /> {value === null ? "Cargar" : "Editar"}
                  </Button>
                </li>
              );
            })}
          </ul>
          {(query.data.basic?.ai_credits_monthly == null || query.data.premium?.ai_credits_monthly == null) && (
            <p role="status" className="mt-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
              Hay planes sin tope cargado. Hasta que se cargue, la IA no está disponible para las startups de ese plan.
            </p>
          )}
        </>
      )}
      {editing && (
        <PlanCreditsDialog
          plan={editing}
          current={query.data?.[editing]?.ai_credits_monthly ?? null}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await queryClient.invalidateQueries({ queryKey: ["admin-plan-definitions"] });
            toast.success("Tope de IA guardado.");
          }}
        />
      )}
    </SectionCard>
  );
}

function PlanCreditsDialog({ plan, current, onClose, onSaved }: { plan: PlanTier; current: number | null; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const [credits, setCredits] = useState(current === null ? "" : String(current));
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const errors = validateCreditsAndReason(credits, reason);

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    if (errors.credits || errors.reason) return;
    setBusy(true);
    const result = await postManagePlans(buildPlanDefinitionPayload(plan, parseCredits(credits) as number, reason));
    setBusy(false);
    if (!result.ok) {
      setServerError(result.message);
      return;
    }
    await onSaved();
  };

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={`Tope mensual de IA del plan ${PLAN_LABELS[plan]}`}
      description="El cambio vale para todas las startups de este plan desde la próxima consulta y queda registrado con el motivo."
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <FormField label="Consultas de IA por mes" htmlFor="plan-credits" helpText="Un número entero. 0 deja al plan sin IA; vacío no es válido." error={submitted ? errors.credits : undefined}>
        <Input id="plan-credits" type="number" inputMode="numeric" min={0} step={1} value={credits} onChange={(e) => setCredits(e.target.value)} className="h-11" />
      </FormField>
      <FormField label="Motivo" htmlFor="plan-credits-reason" helpText={`${REASON_HELP} ${reason.trim().length} de ${REASON_MAX}.`} error={submitted ? errors.reason : undefined}>
        <Textarea id="plan-credits-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
      {serverError && (
        <p role="alert" className="text-sm text-destructive-dark">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
