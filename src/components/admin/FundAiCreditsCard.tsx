import { useRef, useState } from "react";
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
import { REASON_MAX, fetchFundAiCredits, postManagePlans } from "@/lib/plans";
import { REASON_HELP, buildFundAiCreditsPayload, parseCredits, validateCreditsAndReason } from "@/lib/planForms";

export const FUND_AI_CREDITS_UNSET = "Sin cargar: el Asistente de todos los fondos no funciona hasta que cargues el tope";

export function fundAiCreditsValueText(value: number | null): string {
  if (value === null) return FUND_AI_CREDITS_UNSET;
  return value === 0 ? "0 (los fondos no tienen consultas de IA)" : `${value.toLocaleString("es-AR")} consultas por mes`;
}

/** Texto del aviso cuando el servidor pide confirmar una baja (409 `confirmation_required`). */
export function lowerCapNotice(affected: number): string {
  return `Vas a bajar el tope de ${affected} ${affected === 1 ? "fondo" : "fondos"}. Confirma para aplicarlo.`;
}

/**
 * Tope mensual de IA de TODOS los fondos (D191): una definición única que carga el admin. No hay tope por fondo ni excepciones.
 * Bajarlo pide confirmar la cantidad de fondos afectados que informa el servidor.
 */
export function FundAiCreditsCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["fund-ai-credits"], queryFn: fetchFundAiCredits, retry: retryUnlessClientError });
  const [editing, setEditing] = useState(false);

  return (
    <SectionCard
      padding="sm"
      title="Consultas de IA de los fondos"
      description="Cantidad de consultas de IA que tiene cada fondo por mes. Es una sola definición para todos los fondos y se renueva el día 1."
      className="mb-6"
    >
      {query.isLoading ? (
        <LoadingCard lines={2} />
      ) : query.isError || !query.data ? (
        <LoadError what="el tope de IA de los fondos" status={errorStatus(query.error)} onRetry={() => void query.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : (
        <div className="py-3 flex items-center justify-between gap-3">
          <p className="text-base text-text-secondary" data-testid="fund-ai-credits-value">
            {fundAiCreditsValueText(query.data.ai_credits_monthly)}
          </p>
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)} aria-label={`${query.data.configured ? "Editar" : "Cargar"} el tope de consultas de IA de los fondos`}>
            <Pencil aria-hidden="true" /> {query.data.configured ? "Editar" : "Cargar"}
          </Button>
        </div>
      )}
      {editing && (
        <FundAiCreditsDialog
          current={query.data?.ai_credits_monthly ?? null}
          onClose={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false);
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ["fund-ai-credits"] }),
              queryClient.invalidateQueries({ queryKey: ["admin-fund-plan"] }),
              queryClient.invalidateQueries({ queryKey: ["admin-fund-plans-all"] }),
              queryClient.invalidateQueries({ queryKey: ["admin-plan-definitions"] }),
            ]);
            toast.success("Tope de IA de los fondos guardado.");
          }}
        />
      )}
    </SectionCard>
  );
}

function FundAiCreditsDialog({ current, onClose, onSaved }: { current: number | null; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const [credits, setCredits] = useState(current === null ? "" : String(current));
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // Baja pendiente de confirmar: el número de fondos lo da el servidor y es el que se reenvía.
  const [pending, setPending] = useState<{ affected: number; value: number } | null>(null);
  const inflight = useRef(false);
  const errors = validateCreditsAndReason(credits, reason);
  const parsed = parseCredits(credits);
  // Si cambia el valor, la confirmación ya no corresponde a lo que se va a guardar.
  const confirming = pending !== null && parsed === pending.value;

  const submit = async () => {
    if (inflight.current) return;
    setSubmitted(true);
    setServerError(null);
    if (errors.credits || errors.reason) return;
    const value = parsed as number;
    inflight.current = true;
    setBusy(true);
    try {
      const result = await postManagePlans(buildFundAiCreditsPayload(value, reason, confirming ? pending.affected : undefined));
      if (!result.ok) {
        if (result.code === "confirmation_required" && typeof result.body.affected_funds === "number") {
          setPending({ affected: result.body.affected_funds, value });
          return;
        }
        setPending(null);
        setServerError(result.message);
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
      title="Consultas de IA de los fondos"
      description="El cambio vale para todos los fondos desde la próxima consulta y queda registrado con el motivo."
      onSubmit={() => void submit()}
      submitLabel={busy ? "Guardando…" : confirming ? "Confirmar y guardar" : "Guardar"}
      busy={busy}
      error={serverError}
    >
      <FormField label="Consultas de IA por mes" htmlFor="fund-ai-credits" helpText="Un número entero. 0 deja a todos los fondos sin IA; vacío no es válido." error={submitted ? errors.credits : undefined}>
        <Input id="fund-ai-credits" type="number" inputMode="numeric" min={0} step={1} value={credits} onChange={(e) => setCredits(e.target.value)} />
      </FormField>
      <FormField label="Motivo" htmlFor="fund-ai-credits-reason" helpText={`${REASON_HELP} ${reason.trim().length} de ${REASON_MAX}.`} error={submitted ? errors.reason : undefined}>
        <Textarea id="fund-ai-credits-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
      {confirming && (
        <p role="alert" className="rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base text-text">
          {lowerCapNotice(pending.affected)}
        </p>
      )}
    </FormDialog>
  );
}
