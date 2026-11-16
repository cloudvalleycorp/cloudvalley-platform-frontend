import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/FormField";
import { PAYER_LABELS, REASON_MAX, type PlanPayer, type PlanTier } from "@/lib/plans";
import { REASON_HELP, type SourceFormErrors, type SourceFormState } from "@/lib/planForms";

export type FundOption = { fund_id: string; name: string; is_active: boolean };

export function ReasonField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <FormField label="Motivo" htmlFor="plan-reason" helpText={`${REASON_HELP} ${value.trim().length} de ${REASON_MAX}.`} error={error}>
      <Textarea id="plan-reason" value={value} onChange={(e) => onChange(e.target.value)} rows={3} maxLength={REASON_MAX + 200} aria-invalid={error ? true : undefined} />
    </FormField>
  );
}

/** Campos de una fuente de plan (plan, pagador, fondo, vigencia, revisión y motivo). Los usan "Conceder fuente" y el alta de empresa. */
export function PlanSourceFields({
  form,
  set,
  errors,
  showErrors,
  funds,
  fundsFailed,
  minDate,
  hidePlanChoice = false,
  idPrefix = "plan",
}: {
  form: SourceFormState;
  set: (patch: Partial<SourceFormState>) => void;
  errors: SourceFormErrors;
  showErrors: boolean;
  funds: FundOption[];
  fundsFailed: boolean;
  minDate?: string;
  /** En el alta de empresa el plan ya se eligió arriba (Premium). */
  hidePlanChoice?: boolean;
  idPrefix?: string;
}) {
  const payerOptions: PlanPayer[] = form.plan === "premium" ? ["startup", "fund", "granted"] : ["none", "startup", "fund", "granted"];
  const id = (n: string) => `${idPrefix}-${n}`;
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {!hidePlanChoice && (
          <FormField label="Plan" htmlFor={id("tier")}>
            <Select value={form.plan} onValueChange={(v: PlanTier) => set({ plan: v })}>
              <SelectTrigger id={id("tier")} className="h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="basic">Basic</SelectItem>
                <SelectItem value="premium">Premium</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
        )}
        <FormField label="Quién paga" htmlFor={id("payer")} error={showErrors ? errors.payer : undefined}>
          <Select value={form.plan === "premium" && form.payer === "none" ? "" : form.payer} onValueChange={(v: PlanPayer) => set({ payer: v, fundId: v === "fund" ? form.fundId : "" })}>
            <SelectTrigger id={id("payer")} className="h-11"><SelectValue placeholder="Elegir…" /></SelectTrigger>
            <SelectContent>
              {payerOptions.map((p) => (
                <SelectItem key={p} value={p}>{PAYER_LABELS[p]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </div>

      {form.payer === "fund" && (
        <FormField label="Fondo que paga" htmlFor={id("fund")} error={showErrors ? errors.fundId : fundsFailed ? "No pudimos cargar los fondos. Cierra y vuelve a abrir para reintentar." : undefined}>
          <Select value={form.fundId} onValueChange={(v) => set({ fundId: v })}>
            <SelectTrigger id={id("fund")} className="h-11"><SelectValue placeholder="Elegir fondo…" /></SelectTrigger>
            <SelectContent>
              {funds.length === 0 ? (
                <div className="px-3 py-2 text-xs text-muted-foreground">No hay fondos activos.</div>
              ) : (
                funds.map((f) => <SelectItem key={f.fund_id} value={f.fund_id}>{f.name}</SelectItem>)
              )}
            </SelectContent>
          </Select>
        </FormField>
      )}

      <FormField label="Vigencia" htmlFor={id("validity")} error={showErrors ? errors.validUntil : undefined}>
        <Select value={form.validity} onValueChange={(v: "date" | "none") => set({ validity: v })}>
          <SelectTrigger id={id("validity")} className="h-11"><SelectValue placeholder="Elegir…" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="date">Hasta una fecha</SelectItem>
            <SelectItem value="none">Sin vencimiento</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
      {form.validity === "date" && (
        <FormField label="Vigente hasta (inclusive)" htmlFor={id("valid-until")}>
          <Input id={id("valid-until")} type="date" min={minDate} value={form.validUntil} onChange={(e) => set({ validUntil: e.target.value })} className="h-11" />
        </FormField>
      )}

      <FormField
        label={form.payer === "granted" ? "Fecha de revisión (obligatoria)" : "Fecha de revisión (opcional)"}
        htmlFor={id("review-at")}
        helpText="Cuándo volver a mirar esta fuente. Entra en la lista de revisión."
        error={showErrors ? errors.reviewAt : undefined}
      >
        <Input id={id("review-at")} type="date" value={form.reviewAt} onChange={(e) => set({ reviewAt: e.target.value })} className="h-11" />
      </FormField>

      <ReasonField value={form.reason} onChange={(v) => set({ reason: v })} error={showErrors ? errors.reason : undefined} />

    </>
  );
}
