import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { SectionCard } from "@/components/SectionCard";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { redirectToLogin } from "@/lib/navigation";
import { PLAN_LABELS, REASON_MAX, fetchPlanDefinitions, postManagePlans, type PlanTier } from "@/lib/plans";
import { REASON_HELP, buildCoveredCreditsPayload, buildPlanDefinitionPayload, parseCredits, validateCreditsAndReason } from "@/lib/planForms";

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
  // Sesión vencida: lleva a /login conservando el destino en ?next= (no es un problema de conexión).
  const loadStatus = errorStatus(query.error);
  useEffect(() => {
    if (loadStatus === 401) redirectToLogin();
  }, [loadStatus]);
  const [editing, setEditing] = useState<PlanTier | null>(null);
  const [editingCovered, setEditingCovered] = useState(false);

  return (
    <SectionCard
      padding="sm"
      title="Tope mensual de IA por plan"
      description="Cantidad de consultas de IA que tiene cada startup por mes según su plan. Se renueva el día 1. Una excepción por startup se carga en su ficha. El tope de los fondos va en su propia tarjeta."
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
                    <p className="text-base font-medium text-text">{PLAN_LABELS[p]}</p>
                    <p className="text-base text-text-secondary">{creditsText(value)}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(p)} aria-label={`Editar el tope de IA del plan ${PLAN_LABELS[p]}`}>
                    <Pencil size={14} aria-hidden="true" /> {value === null ? "Cargar" : "Editar"}
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-border py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-medium text-text">Tope de consultas de IA de startups cubiertas por un fondo</p>
              <p className="text-base text-text-secondary">{query.data.premium?.ai_credits_monthly_fund_covered == null ? "Sin cargar" : creditsText(query.data.premium.ai_credits_monthly_fund_covered)}</p>
              <p className="text-xs text-text-secondary mt-1">Lo usa el Premium incluido de las startups que entran por invitación de un fondo. Tiene que ser menor que el tope del plan Premium.</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setEditingCovered(true)}
              aria-label={`${query.data.premium?.ai_credits_monthly_fund_covered == null ? "Cargar" : "Editar"} el tope de consultas de IA de startups cubiertas`}
            >
              <Pencil size={14} aria-hidden="true" /> {query.data.premium?.ai_credits_monthly_fund_covered == null ? "Cargar" : "Editar"}
            </Button>
          </div>
          {(query.data.basic?.ai_credits_monthly == null || query.data.premium?.ai_credits_monthly == null) && (
            <p role="status" className="mt-3 rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base">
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
      {editingCovered && (
        <PlanCreditsDialog
          covered
          plan="premium"
          current={query.data?.premium?.ai_credits_monthly_fund_covered ?? null}
          onClose={() => setEditingCovered(false)}
          onSaved={async () => {
            setEditingCovered(false);
            await queryClient.invalidateQueries({ queryKey: ["admin-plan-definitions"] });
            toast.success("Tope de consultas de IA de startups cubiertas guardado.");
          }}
        />
      )}
    </SectionCard>
  );
}

const COVERED_REQUIRED_TEXT = "No puedes vaciar este tope mientras haya fondos Premium con invitaciones activas o startups cubiertas.";

function PlanCreditsDialog({ plan, current, covered = false, onClose, onSaved }: { plan: PlanTier; current: number | null; covered?: boolean; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const [credits, setCredits] = useState(current === null ? "" : String(current));
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const inflight = useRef(false); // guarda síncrona contra el doble clic
  const errors = validateCreditsAndReason(credits, reason);

  const submit = async () => {
    if (inflight.current) return;
    setSubmitted(true);
    setServerError(null);
    if (errors.credits || errors.reason) return;
    const value = parseCredits(credits) as number;
    inflight.current = true;
    setBusy(true);
    try {
      const result = await postManagePlans(covered ? buildCoveredCreditsPayload(value, reason) : buildPlanDefinitionPayload(plan, value, reason));
      if (!result.ok) {
        setServerError(covered && result.code === "covered_required" ? COVERED_REQUIRED_TEXT : result.message);
        return;
      }
      await onSaved();
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  return (
    <FormDialog
      size="narrow"
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={covered ? "Tope de consultas de IA de startups cubiertas por un fondo" : `Tope mensual de IA del plan ${PLAN_LABELS[plan]}`}
      description={covered ? "Es el tope mensual de consultas de las startups que usan el Premium incluido de un fondo. Queda registrado con el motivo." : "El cambio vale para todas las startups de este plan desde la próxima consulta y queda registrado con el motivo."}
      onSubmit={() => void submit()}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <FormField label="Consultas de IA por mes" htmlFor="plan-credits" helpText="Un número entero. 0 deja al plan sin IA; vacío no es válido." error={submitted ? errors.credits : undefined}>
        <Input id="plan-credits" type="number" inputMode="numeric" min={0} step={1} value={credits} onChange={(e) => setCredits(e.target.value)} />
      </FormField>
      <FormField label="Motivo" htmlFor="plan-credits-reason" helpText={`${REASON_HELP} ${reason.trim().length} de ${REASON_MAX}.`} error={submitted ? errors.reason : undefined}>
        <Textarea id="plan-credits-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
      {serverError && (
        <p role="alert" className="text-base text-danger">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
