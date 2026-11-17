import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { PLAN_LABELS, REASON_MAX, fetchFundPlans, formatPlanDate, postManagePlans, todayIso, type AdminFundPlan, type AdminFundPlanData, type PlanTier } from "@/lib/plans";
import { FundInvitationsAdmin } from "@/components/admin/FundInvitationsAdmin";
import { creditsText } from "@/components/admin/AiCreditsPlansCard";
import { REASON_HELP, buildFundPlanPayload, validateFundPlanForm, type FundPlanFormState } from "@/lib/planForms";

/** "3 de 10" cuando hay tope, "Sin definir" cuando el fondo no tiene tope cargado. Un tope de 0 es 0, no "sin definir". */
export function capText(plan: AdminFundPlanData | null): string {
  if (!plan || plan.connection_cap === null || plan.connection_cap === undefined) return "Sin definir";
  return `${plan.connected_count} de ${plan.connection_cap}`;
}

export function reservedText(plan: AdminFundPlanData | null): string {
  if (!plan) return "—";
  const n = plan.reserved_invites_count ?? 0;
  return `${n} reservada${n === 1 ? "" : "s"} por invitaciones`;
}

/** Plan del fondo, tope, ocupación e invitaciones reservadas (solo admin). Edición con motivo obligatorio. */
export function FundPlanPanel({ fundId, fundName }: { fundId: string; fundName: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-fund-plan", fundId],
    queryFn: async () => (await fetchFundPlans({ fundId, limit: 1 })).items[0] ?? null,
    retry: retryUnlessClientError,
  });
  const [editing, setEditing] = useState(false);

  if (query.isLoading) return <LoadingCard lines={3} />;
  if (query.isError || !query.data) {
    return <LoadError what="el plan del fondo" status={query.isError ? errorStatus(query.error) : 404} onRetry={() => void query.refetch()} forbiddenHint="Solo un admin puede verlo." />;
  }
  const data: AdminFundPlan = query.data;
  const plan = data.fund_plan;

  return (
    <section aria-labelledby={`fund-plan-${fundId}`} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <h2 id={`fund-plan-${fundId}`} className="text-sm font-medium text-foreground">Plan y cupos</h2>
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          <Pencil size={14} aria-hidden="true" /> {plan ? "Editar tope y plan" : "Cargar tope y plan"}
        </Button>
      </div>

      {(data.missing_plan || !plan) && (
        <p role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          Este fondo no tiene plan ni tope cargado. No puede conectar startups hasta que lo cargues.
        </p>
      )}

      {plan && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Plan y cupos de {fundName}</caption>
            <tbody>
              <tr className="border-t border-border">
                <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Plan</th>
                <td className="py-2.5 text-foreground">{plan.plan ? PLAN_LABELS[plan.plan] : "—"}</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Vigencia</th>
                <td className="py-2.5 text-foreground">{formatPlanDate(plan.plan_valid_until) ? `Hasta el ${formatPlanDate(plan.plan_valid_until)}` : "Sin vencimiento"}</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Startups conectadas</th>
                <td className="py-2.5 text-foreground">
                  {capText(plan)}
                  {plan.connection_cap === 0 && <span className="text-muted-foreground">{" "}(no puede conectar startups)</span>}
                </td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Invitaciones</th>
                <td className="py-2.5 text-foreground">{reservedText(plan)}</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Tope mensual de IA</th>
                <td className="py-2.5 text-foreground">{creditsText(plan.ai_credits_monthly)}</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Cupos libres</th>
                <td className="py-2.5 text-foreground">{plan.connection_cap === null ? "—" : plan.available}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <FundInvitationsAdmin fundId={fundId} fundName={fundName} plan={plan} />

      {editing && (
        <FundPlanDialog
          fundId={fundId}
          fundName={fundName}
          plan={plan}
          onClose={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false);
            await queryClient.invalidateQueries({ queryKey: ["admin-fund-plan", fundId] });
            await queryClient.invalidateQueries({ queryKey: ["admin-fund-plans-all"] });
            toast.success("Plan del fondo guardado.");
          }}
        />
      )}
    </section>
  );
}

export function FundPlanDialog({
  fundId,
  fundName,
  plan,
  onClose,
  onSaved,
}: {
  fundId: string;
  fundName: string;
  plan: AdminFundPlanData | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const creating = !plan;
  const original = useMemo(() => (plan ? { plan: plan.plan, cap: plan.connection_cap, until: plan.plan_valid_until, credits: plan.ai_credits_monthly ?? null } : null), [plan]);
  const [form, setForm] = useState<FundPlanFormState>({
    cap: plan && plan.connection_cap !== null && plan.connection_cap !== undefined ? String(plan.connection_cap) : "",
    credits: plan?.ai_credits_monthly !== null && plan?.ai_credits_monthly !== undefined ? String(plan.ai_credits_monthly) : "",
    plan: (plan?.plan ?? "basic") as PlanTier,
    validUntil: plan?.plan_valid_until ?? "",
    reason: "",
  });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const errors = validateFundPlanForm(form, { creating, originalUntil: plan?.plan_valid_until ?? null });
  const set = (patch: Partial<FundPlanFormState>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    if (Object.keys(errors).length > 0) return;
    const payload = buildFundPlanPayload(fundId, form, original);
    if (!creating && Object.keys(payload).every((k) => ["action", "fund_id", "reason"].includes(k))) {
      setServerError("No has cambiado nada del plan. Modifica algún dato o cancela.");
      return;
    }
    setBusy(true);
    const result = await postManagePlans(payload);
    setBusy(false);
    if (!result.ok) {
      setServerError(result.code === "covered_required" ? "Para pasar el fondo a Premium primero hay que cargar el cupo de IA de las startups cubiertas (en Planes y datos, tope mensual de IA por plan)." : result.message);
      return;
    }
    await onSaved();
  };

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={creating ? "Cargar tope y plan del fondo" : "Editar tope y plan del fondo"}
      description={`Fondo: ${fundName}. Bajar el tope no desconecta a nadie: solo frena conexiones nuevas. El cambio queda registrado con tu motivo.`}
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <FormField
        label="Tope de startups conectadas"
        htmlFor="fund-cap"
        helpText={creating ? "Obligatorio al crear. Escribe 0 si todavía no puede conectar." : "Vacío deja el tope como está. 0 significa que no puede conectar."}
        error={submitted ? errors.cap : undefined}
      >
        <Input id="fund-cap" type="number" inputMode="numeric" min={0} max={10000} step={1} value={form.cap} onChange={(e) => set({ cap: e.target.value })} className="h-11" />
      </FormField>
      <FormField
        label="Tope mensual de IA del fondo (consultas)"
        htmlFor="fund-credits"
        helpText="Es el cupo del Asistente del fondo. Vacío deja el valor como está (sin definir si todavía no se cargó); 0 deja al fondo sin IA."
        error={submitted ? errors.credits : undefined}
      >
        <Input id="fund-credits" type="number" inputMode="numeric" min={0} step={1} value={form.credits ?? ""} onChange={(e) => set({ credits: e.target.value })} className="h-11" aria-describedby={undefined} />
      </FormField>
      <FormField label="Plan" htmlFor="fund-plan-tier">
        <Select value={form.plan} onValueChange={(v: PlanTier) => set({ plan: v })}>
          <SelectTrigger id="fund-plan-tier" className="h-11"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="basic">Basic</SelectItem>
            <SelectItem value="premium">Premium</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
      <FormField label="Vigente hasta (inclusive)" htmlFor="fund-valid-until" helpText="Vacío significa sin vencimiento." error={submitted ? errors.validUntil : undefined}>
        <Input id="fund-valid-until" type="date" min={todayIso()} value={form.validUntil} onChange={(e) => set({ validUntil: e.target.value })} className="h-11" />
      </FormField>
      <FormField label="Motivo" htmlFor="fund-plan-reason" helpText={`${REASON_HELP} ${form.reason.trim().length} de ${REASON_MAX}.`} error={submitted ? errors.reason : undefined}>
        <Textarea id="fund-plan-reason" rows={3} value={form.reason} onChange={(e) => set({ reason: e.target.value })} aria-invalid={submitted && errors.reason ? true : undefined} />
      </FormField>
      {serverError && (
        <p role="alert" className="text-sm text-destructive-dark">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
