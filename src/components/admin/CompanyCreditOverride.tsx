import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { ReasonField } from "@/components/admin/PlanSourceFields";
import { creditsText } from "@/components/admin/AiCreditsPlansCard";
import { formatPlanDate, type AdminCompanyPlan, isValidReason, postManagePlans, todayIso, REASON_MAX, REASON_MIN } from "@/lib/plans";
import { buildRemoveOverridePayload, buildSetOverridePayload, validateOverrideForm, type OverrideFormState } from "@/lib/planForms";

type Override = { ai_credits_monthly: number | null; valid_until: string | null; review_at: string | null };

/**
 * Excepción del tope mensual de IA de UNA empresa (D99): reemplaza el tope de su plan hasta una vigencia o una fecha de revisión.
 * Lo vigente sale de `manage-plans` (`credit_override` y `ai_credits_effective`). Si el servidor no lo informa (`undefined`),
 * no se sabe si hay una: se dice y "Quitar" queda deshabilitado en vez de ofrecerse a ciegas.
 * El consumo del mes de la startup todavía no lo informa el servidor (necesita backend: ver informe ADM-07).
 */
export function CompanyCreditOverride({
  companyId,
  companyName,
  override,
  effective,
  onChanged,
}: {
  companyId: string;
  companyName: string;
  override?: AdminCompanyPlan["credit_override"];
  effective?: AdminCompanyPlan["ai_credits_effective"];
  onChanged?: () => void;
}) {
  const [dialog, setDialog] = useState<"set" | "remove" | null>(null);
  const [last, setLast] = useState<{ kind: "set"; override: Override } | { kind: "removed" } | null>(null);
  const known = override !== undefined;
  const hasOverride = !!override;

  return (
    <section aria-labelledby={`credit-override-${companyId}`} className="space-y-3 border-t border-border pt-4">
      <div>
        <h3 id={`credit-override-${companyId}`} className="text-base font-medium text-text">
          {effective ? "Tope de IA que rige hoy" : "Tope mensual de IA de esta startup"}
        </h3>
        {effective && (
          <p className="mt-1 text-base text-text" data-testid="credit-effective">
            {creditsText(effective.value)}
            {effective.source === "override" ? " (por excepción)" : effective.source === "plan" ? " (el de su plan)" : ""}.
          </p>
        )}
      </div>
      <p className="text-sm text-text-secondary">
        Por defecto vale el tope de su plan. Una excepción lo reemplaza hasta una fecha de vigencia o de revisión.
      </p>
      {!known && <p className="text-base text-text-secondary">No se pudo leer si ya hay una excepción cargada.</p>}
      {known && !hasOverride && <p className="text-base text-text-secondary">No hay una excepción cargada.</p>}
      {override && (
        <p className="rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base" data-testid="credit-override-current">
          {override.active ? "Excepción vigente" : "Excepción sin efecto"}
          {override.valid_until ? (override.active ? `, hasta el ${formatPlanDate(override.valid_until)}` : `: venció el ${formatPlanDate(override.valid_until)}`) : ""}
          {override.review_at ? `, a revisar el ${formatPlanDate(override.review_at)}` : ""}.
          {override.reason ? ` Motivo: ${override.reason}` : ""}
        </p>
      )}
      {last?.kind === "set" && (
        <p role="status" className="rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base">
          Excepción cargada
          {last.override.valid_until ? `, hasta el ${formatPlanDate(last.override.valid_until)}` : ""}
          {last.override.review_at ? `, a revisar el ${formatPlanDate(last.override.review_at)}` : ""}.
        </p>
      )}
      {last?.kind === "removed" && (
        <p role="status" className="rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base">La excepción se quitó. Vuelve a valer el tope del plan.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => setDialog("set")}>{override?.active ? "Cambiar excepción" : "Fijar excepción"}</Button>
        <Button size="sm" variant="danger" onClick={() => setDialog("remove")} disabled={!hasOverride}>Quitar excepción</Button>
      </div>
      {dialog === "set" && (
        <SetOverrideDialog
          companyId={companyId}
          companyName={companyName}
          onClose={() => setDialog(null)}
          onSaved={(override) => {
            setDialog(null);
            setLast({ kind: "set", override });
            onChanged?.();
            toast.success("Excepción de tope de IA guardada.");
          }}
        />
      )}
      {dialog === "remove" && (
        <RemoveOverrideDialog
          companyId={companyId}
          companyName={companyName}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setLast({ kind: "removed" });
            onChanged?.();
            toast.success("Excepción de tope de IA quitada.");
          }}
        />
      )}
    </section>
  );
}

function SetOverrideDialog({ companyId, companyName, onClose, onSaved }: { companyId: string; companyName: string; onClose: () => void; onSaved: (o: Override) => void }) {
  const [form, setForm] = useState<OverrideFormState>({ credits: "", mode: "valid_until", date: "", reason: "" });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const errors = validateOverrideForm(form);
  const set = (patch: Partial<OverrideFormState>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    if (errors.credits || errors.date || errors.reason) return;
    setBusy(true);
    const result = await postManagePlans(buildSetOverridePayload(companyId, form));
    setBusy(false);
    if (!result.ok) {
      setServerError(result.message);
      return;
    }
    const o = (result.body.override ?? null) as Override | null;
    onSaved(o ?? { ai_credits_monthly: Number(form.credits), valid_until: form.mode === "valid_until" ? form.date : null, review_at: form.mode === "review_at" ? form.date : null });
  };

  return (
    <FormDialog
      size="narrow"
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Fijar excepción de tope de IA"
      description={`Startup: ${companyName}. Reemplaza el tope de su plan hasta la fecha elegida y queda registrada con el motivo.`}
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <FormField label="Consultas de IA por mes" htmlFor="override-credits" helpText="Un número entero. 0 deja a la startup sin IA." error={submitted ? errors.credits : undefined}>
        <Input id="override-credits" type="number" inputMode="numeric" min={0} step={1} value={form.credits} onChange={(e) => set({ credits: e.target.value })} />
      </FormField>
      <FormField label="Tipo de fecha" htmlFor="override-mode">
        <Select value={form.mode} onValueChange={(v: "valid_until" | "review_at") => set({ mode: v })}>
          <SelectTrigger id="override-mode"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="valid_until">Vigente hasta</SelectItem>
            <SelectItem value="review_at">Fecha de revisión</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
      <FormField
        label={form.mode === "valid_until" ? "Vigente hasta (inclusive)" : "Revisar el"}
        htmlFor="override-date"
        helpText={form.mode === "valid_until" ? "Después de esa fecha vuelve a valer el tope del plan." : "Entra en la lista de revisión; la excepción sigue vigente hasta que se quite."}
        error={submitted ? errors.date : undefined}
      >
        <Input id="override-date" type="date" min={form.mode === "valid_until" ? todayIso() : undefined} value={form.date} onChange={(e) => set({ date: e.target.value })} />
      </FormField>
      <ReasonField value={form.reason} onChange={(v) => set({ reason: v })} error={submitted ? errors.reason : undefined} />
      {serverError && (
        <p role="alert" className="text-base text-danger">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}

function RemoveOverrideDialog({ companyId, companyName, onClose, onSaved }: { companyId: string; companyName: string; onClose: () => void; onSaved: () => void }) {
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const invalid = !isValidReason(reason);

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    if (invalid) return;
    setBusy(true);
    const result = await postManagePlans(buildRemoveOverridePayload(companyId, reason));
    setBusy(false);
    if (!result.ok) {
      setServerError(result.message);
      return;
    }
    onSaved();
  };

  return (
    <FormDialog
      size="narrow"
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Quitar excepción de tope de IA"
      description={`Startup: ${companyName}. Vuelve a valer el tope de su plan. Queda registrado con el motivo.`}
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : "Quitar excepción"}
      submitVariant="destructive"
      busy={busy}
    >
      <ReasonField value={reason} onChange={setReason} error={submitted && invalid ? `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.` : undefined} />
      {serverError && (
        <p role="alert" className="text-base text-danger">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
