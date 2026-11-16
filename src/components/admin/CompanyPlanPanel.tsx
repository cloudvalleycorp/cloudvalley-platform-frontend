import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import { CompanyCreditOverride } from "@/components/admin/CompanyCreditOverride";
import { PlanSourceFields, ReasonField, type FundOption } from "@/components/admin/PlanSourceFields";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { Badge } from "@/components/ui/badge";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { API_BASE_URL } from "@/lib/apiConfig";
import {
  PAYER_LABELS,
  PLAN_LABELS,
  PLAN_STATE_LABELS,
  REASON_MAX,
  fetchCompanyPlans,
  formatPlanDate,
  postManagePlans,
  todayIso,
  type AdminCompanyPlan,
  type PlanPayer,
  type PlanSource,
  type PlanTier,
} from "@/lib/plans";
import {
  REASON_HELP,
  buildGrantPayload,
  buildSourceStatusPayload,
  buildUpdatePayload,
  emptySourceForm,
  hasSourceChanges,
  sourceToForm,
  validateSourceForm,
  type SourceFormState,
} from "@/lib/planForms";

const LIST_FUNDS_URL = `${API_BASE_URL}/list-funds`;


/** Fondos para nombrar al pagador y elegirlo. Misma clave y forma que la lista de AdminFunds. */
export function useFundOptions(enabled = true) {
  return useQuery({
    queryKey: ["admin-funds"],
    enabled,
    queryFn: async () => {
      const res = await fetch(LIST_FUNDS_URL, { credentials: "include" });
      if (!res.ok) throw new Error("No se pudo cargar fondos");
      const data = await res.json();
      return (Array.isArray(data?.funds) ? data.funds : []) as FundOption[];
    },
  });
}

export function sourceValidityText(valid_until: string | null): string {
  const d = formatPlanDate(valid_until);
  return d ? `Hasta el ${d}` : "Sin vencimiento";
}

type Dialog =
  | { kind: "grant" }
  | { kind: "update"; source: PlanSource }
  | { kind: "status"; source: PlanSource; to: "active" | "suspended" };

/**
 * Plan efectivo de una startup y sus fuentes (solo admin). Todo sale de `manage-plans`: después de cada escritura
 * se vuelve a leer del servidor, nunca se asume el resultado.
 */
export function CompanyPlanPanel({ companyId, companyName }: { companyId: string; companyName: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-company-plan", companyId],
    queryFn: async () => (await fetchCompanyPlans({ companyId, limit: 1 })).items[0] ?? null,
    retry: retryUnlessClientError,
  });
  const funds = useFundOptions();
  const fundName = (id: string | null) => (id ? funds.data?.find((f) => f.fund_id === id)?.name ?? "Fondo sin nombre cargado" : null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["admin-company-plan", companyId] });
    await queryClient.invalidateQueries({ queryKey: ["admin-company-plans-all"] });
  };

  if (query.isLoading) return <LoadingCard lines={4} />;
  if (query.isError) {
    return <LoadError what="el plan de la startup" status={errorStatus(query.error)} onRetry={() => void query.refetch()} forbiddenHint="Solo un admin puede verlo." />;
  }
  const data: AdminCompanyPlan | null = query.data ?? null;
  if (!data) {
    return <LoadError what="el plan de la startup" status={404} onRetry={() => void query.refetch()} />;
  }
  const eff = data.effective;

  return (
    <section aria-labelledby={`plan-${companyId}`} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`plan-${companyId}`} className="text-sm font-medium text-foreground">Plan efectivo</h2>
          {eff && eff.tier ? (
            <p className="mt-1 text-sm text-foreground">
              {PLAN_LABELS[eff.tier]}
              {eff.state ? `, ${PLAN_STATE_LABELS[eff.state].toLowerCase()}` : ""}
              {eff.payer_type ? `. Paga: ${eff.payer_type === "fund" ? fundName(eff.payer_fund_id) ?? "un fondo" : PAYER_LABELS[eff.payer_type].toLowerCase()}` : ""}
              {eff.valid_until ? `. ${sourceValidityText(eff.valid_until)}` : ""}.
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">No se pudo calcular el plan efectivo ahora.</p>
          )}
        </div>
        <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "grant" })}>
          <Plus size={14} aria-hidden="true" /> Conceder fuente
        </Button>
      </div>

      {data.missing_plan && (
        <p role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          Esta startup no tiene un plan cargado. Se trata como Basic hasta que concedas una fuente.
        </p>
      )}

      {data.sources.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay fuentes de plan para esta startup.</p>
      ) : (
        <div className="overflow-x-auto border border-border rounded-lg">
          <table className="w-full text-sm">
            <caption className="sr-only">Fuentes del plan de {companyName}</caption>
            <thead>
              <tr className="text-xs text-muted-foreground border-b border-border">
                {["Plan", "Quién paga", "Vigencia", "Revisión", "Estado", "Motivo", "Acciones"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 text-left font-normal whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.sources.map((s) => (
                <tr key={s.source_id} className="border-b border-border last:border-0 align-top">
                  <th scope="row" className="px-4 py-3 text-left font-medium text-foreground whitespace-nowrap">{PLAN_LABELS[s.plan]}</th>
                  <td className="px-4 py-3 text-foreground">{s.payer_type === "fund" ? fundName(s.payer_fund_id) ?? "Un fondo" : PAYER_LABELS[s.payer_type]}</td>
                  <td className="px-4 py-3 text-foreground whitespace-nowrap">{sourceValidityText(s.valid_until)}</td>
                  <td className="px-4 py-3 text-foreground whitespace-nowrap">{formatPlanDate(s.review_at) ?? "—"}</td>
                  <td className="px-4 py-3">
                    <Badge variant={s.status === "active" ? "success" : "secondary"}>{s.status === "active" ? "Activa" : "Suspendida"}</Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground max-w-xs break-words">{s.reason ?? "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "update", source: s })} aria-label={`Actualizar la fuente ${PLAN_LABELS[s.plan]} de ${companyName}`}>
                        Actualizar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDialog({ kind: "status", source: s, to: s.status === "active" ? "suspended" : "active" })}
                        aria-label={`${s.status === "active" ? "Suspender" : "Reactivar"} la fuente ${PLAN_LABELS[s.plan]} de ${companyName}`}
                      >
                        {s.status === "active" ? "Suspender" : "Reactivar"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CompanyCreditOverride companyId={companyId} companyName={companyName} />

      {dialog && (dialog.kind === "grant" || dialog.kind === "update") && (
        <SourceDialog
          key={dialog.kind === "update" ? dialog.source.source_id : "grant"}
          companyId={companyId}
          companyName={companyName}
          source={dialog.kind === "update" ? dialog.source : null}
          funds={(funds.data ?? []).filter((f) => f.is_active)}
          fundsFailed={funds.isError}
          onClose={() => setDialog(null)}
          onSaved={async (message) => {
            setDialog(null);
            await refresh();
            toast.success(message);
          }}
        />
      )}
      {dialog && dialog.kind === "status" && (
        <StatusDialog
          companyId={companyId}
          companyName={companyName}
          source={dialog.source}
          to={dialog.to}
          onClose={() => setDialog(null)}
          onSaved={async (message) => {
            setDialog(null);
            await refresh();
            toast.success(message);
          }}
        />
      )}
    </section>
  );
}

function SourceDialog({
  companyId,
  companyName,
  source,
  funds,
  fundsFailed,
  onClose,
  onSaved,
}: {
  companyId: string;
  companyName: string;
  source: PlanSource | null;
  funds: FundOption[];
  fundsFailed: boolean;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
}) {
  const [form, setForm] = useState<SourceFormState>(() => (source ? sourceToForm(source) : emptySourceForm()));
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // Un solo id por apertura: si el envío se repite (reintento tras un corte), el servidor no duplica la fuente.
  const requestId = useRef<string>(typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  const set = (patch: Partial<SourceFormState>) => setForm((f) => ({ ...f, ...patch }));
  const errors = useMemo(() => validateSourceForm(form, source), [form, source]);
  const showErrors = submitted;

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    if (Object.keys(errors).length > 0) return;
    const payload = source ? buildUpdatePayload(companyId, source, form) : buildGrantPayload(companyId, form, requestId.current);
    if (source && !hasSourceChanges(payload)) {
      setServerError("No has cambiado nada de la fuente. Modifica algún dato o cancela.");
      return;
    }
    setBusy(true);
    const result = await postManagePlans(payload);
    setBusy(false);
    if (!result.ok) {
      setServerError(result.message);
      return;
    }
    await onSaved(source ? "Fuente actualizada." : "Fuente concedida.");
  };

  const payerText = form.payer === "fund" ? funds.find((f) => f.fund_id === form.fundId)?.name ?? "fondo sin elegir" : PAYER_LABELS[form.payer].toLowerCase();
  const validityText = form.validity === "date" && form.validUntil ? `hasta el ${formatPlanDate(form.validUntil)}` : form.validity === "none" ? "sin vencimiento" : "vigencia sin elegir";

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={source ? "Actualizar fuente de plan" : "Conceder fuente de plan"}
      description={`Startup: ${companyName}. El cambio queda registrado con tu motivo.`}
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
      contentClassName="sm:max-w-lg"
    >
      <PlanSourceFields form={form} set={set} errors={errors} showErrors={showErrors} funds={funds} fundsFailed={fundsFailed} minDate={source ? undefined : todayIso()} />

      <p className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
        Vas a guardar: {companyName}, plan {PLAN_LABELS[form.plan]}, paga {payerText}, {validityText}.
      </p>
      {serverError && (
        <p role="alert" className="text-sm text-destructive-dark">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}

function StatusDialog({
  companyId,
  companyName,
  source,
  to,
  onClose,
  onSaved,
}: {
  companyId: string;
  companyName: string;
  source: PlanSource;
  to: "active" | "suspended";
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const valid = reason.trim().length >= 10 && reason.trim().length <= REASON_MAX;
  const suspending = to === "suspended";

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    if (!valid) return;
    setBusy(true);
    const result = await postManagePlans(buildSourceStatusPayload(companyId, source.source_id, to, reason));
    setBusy(false);
    if (!result.ok) {
      setServerError(result.message);
      return;
    }
    await onSaved(suspending ? "Fuente suspendida." : "Fuente reactivada.");
  };

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={suspending ? "Suspender fuente de plan" : "Reactivar fuente de plan"}
      description={
        suspending
          ? `La fuente ${PLAN_LABELS[source.plan]} de ${companyName} deja de contar para su plan. No se borra: la puedes reactivar después.`
          : `La fuente ${PLAN_LABELS[source.plan]} de ${companyName} vuelve a contar para su plan.`
      }
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : suspending ? "Suspender fuente" : "Reactivar fuente"}
      submitVariant={suspending ? "destructive" : "default"}
      busy={busy}
    >
      <ReasonField value={reason} onChange={setReason} error={submitted && !valid ? `El motivo es obligatorio: entre 10 y ${REASON_MAX} caracteres.` : undefined} />
      {serverError && (
        <p role="alert" className="text-sm text-destructive-dark">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
