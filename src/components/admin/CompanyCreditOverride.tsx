import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { ReasonField } from "@/components/admin/PlanSourceFields";
import { creditsText } from "@/components/admin/AiCreditsPlansCard";
import { formatPlanDate, isValidReason, postManagePlans, todayIso, REASON_MAX, REASON_MIN } from "@/lib/plans";
import { buildRemoveOverridePayload, buildSetOverridePayload, validateOverrideForm, type OverrideFormState } from "@/lib/planForms";

type Override = { ai_credits_monthly: number | null; valid_until: string | null; review_at: string | null };

/**
 * Excepción del tope mensual de IA de UNA empresa (D99): reemplaza el tope de su plan hasta una vigencia o una fecha de revisión.
 * El servidor todavía no informa si una empresa ya tiene una excepción cargada (la lista de empresas no la incluye): por eso acá
 * solo se muestra lo que se cargó en esta sesión y se permite fijarla o quitarla.
 */
export function CompanyCreditOverride({ companyId, companyName }: { companyId: string; companyName: string }) {
  const [dialog, setDialog] = useState<"set" | "remove" | null>(null);
  const [last, setLast] = useState<{ kind: "set"; override: Override } | { kind: "removed" } | null>(null);

  return (
    <section aria-labelledby={`credit-override-${companyId}`} className="space-y-3 border-t border-border pt-4">
      <h3 id={`credit-override-${companyId}`} className="text-sm font-medium text-foreground">Tope mensual de IA de esta startup</h3>
      <p className="text-sm text-muted-foreground">
        Por defecto vale el tope de su plan. Una excepción lo reemplaza hasta una fecha de vigencia o de revisión. Esta pantalla todavía no puede leer si ya hay una cargada.
      </p>
      {last?.kind === "set" && (
        <p role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          Excepción cargada: {creditsText(last.override.ai_credits_monthly)}
          {last.override.valid_until ? `, hasta el ${formatPlanDate(last.override.valid_until)}` : ""}
          {last.override.review_at ? `, a revisar el ${formatPlanDate(last.override.review_at)}` : ""}.
        </p>
      )}
      {last?.kind === "removed" && (
        <p role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">La excepción se quitó. Vuelve a valer el tope del plan.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setDialog("set")}>Fijar excepción</Button>
        <Button size="sm" variant="ghost" onClick={() => setDialog("remove")}>Quitar excepción</Button>
      </div>
      {dialog === "set" && (
        <SetOverrideDialog
          companyId={companyId}
          companyName={companyName}
          onClose={() => setDialog(null)}
          onSaved={(override) => {
            setDialog(null);
            setLast({ kind: "set", override });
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
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Fijar excepción de tope de IA"
      description={`Startup: ${companyName}. Reemplaza el tope de su plan hasta la fecha elegida y queda registrada con el motivo.`}
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <FormField label="Consultas de IA por mes" htmlFor="override-credits" helpText="Un número entero. 0 deja a la startup sin IA." error={submitted ? errors.credits : undefined}>
        <Input id="override-credits" type="number" inputMode="numeric" min={0} step={1} value={form.credits} onChange={(e) => set({ credits: e.target.value })} className="h-11" />
      </FormField>
      <FormField label="Tipo de fecha" htmlFor="override-mode">
        <Select value={form.mode} onValueChange={(v: "valid_until" | "review_at") => set({ mode: v })}>
          <SelectTrigger id="override-mode" className="h-11"><SelectValue /></SelectTrigger>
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
        <Input id="override-date" type="date" min={form.mode === "valid_until" ? todayIso() : undefined} value={form.date} onChange={(e) => set({ date: e.target.value })} className="h-11" />
      </FormField>
      <ReasonField value={form.reason} onChange={(v) => set({ reason: v })} error={submitted ? errors.reason : undefined} />
      {serverError && (
        <p role="alert" className="text-sm text-destructive-dark">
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
        <p role="alert" className="text-sm text-destructive-dark">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
