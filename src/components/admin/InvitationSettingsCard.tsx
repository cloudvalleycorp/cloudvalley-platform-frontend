import { useRef, useState } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { SectionCard } from "@/components/SectionCard";
import { REASON_MAX, postManagePlans } from "@/lib/plans";
import { REASON_HELP, buildInvitationSettingsPayload, validateInvitationSettings, type InvitationSettingsForm } from "@/lib/planForms";

/**
 * Ajustes globales de la invitación de startups por el fondo (`set_invitation_settings`, spec 3.8), solo admin.
 * El contrato no expone una lectura de los valores vigentes: el formulario pide los cuatro valores y el motivo.
 */
export function InvitationSettingsCard() {
  const [editing, setEditing] = useState(false);
  return (
    <SectionCard
      padding="sm"
      title="Invitación de startups por los fondos"
      description="Reglas que valen para todos los fondos: si la función está activa, cuántas invitaciones puede enviar cada fondo por día, cuántas puede recibir un mismo correo por semana y cuánto se espera para reenviar. Cada fondo se activa aparte, en su ficha."
      className="mb-6"
    >
      <Button size="sm" variant="outline" onClick={() => setEditing(true)} aria-label="Editar ajustes de invitación">
        <Pencil size={14} aria-hidden="true" /> Editar ajustes
      </Button>
      {editing && <SettingsDialog onClose={() => setEditing(false)} />}
    </SectionCard>
  );
}

const EMPTY: InvitationSettingsForm = { enabled: "", fundDailyMax: "", recipientWeeklyMax: "", resendCooldown: "", reason: "" };

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState<InvitationSettingsForm>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const inflight = useRef(false); // guarda síncrona contra el doble clic
  const errors = validateInvitationSettings(form);
  const summary =
    form.enabled === ""
      ? "Vas a reemplazar los cuatro valores vigentes para todos los fondos."
      : `Vas a reemplazar los cuatro valores vigentes para todos los fondos. ${
          form.enabled === "off"
            ? "Las invitaciones quedarán apagadas para todos los fondos."
            : "Las invitaciones quedarán encendidas, siempre que cada fondo también las tenga activadas."
        } Se guardará: tope diario por fondo ${form.fundDailyMax || "sin completar"}, tope semanal por correo ${form.recipientWeeklyMax || "sin completar"}, espera para reenviar ${form.resendCooldown || "sin completar"} segundos.`;
  const set = (patch: Partial<InvitationSettingsForm>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (inflight.current) return;
    setSubmitted(true);
    setServerError(null);
    if (Object.keys(errors).length > 0) return;
    inflight.current = true;
    setBusy(true);
    try {
      const result = await postManagePlans(buildInvitationSettingsPayload(form));
      if (!result.ok) {
        setServerError(result.message);
        return;
      }
      toast.success("Ajustes de invitación guardados.");
      onClose();
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Ajustes de invitación de startups"
      description="Aplican a todos los fondos desde el próximo envío. Escribe los cuatro valores y un motivo: el cambio queda registrado."
      onSubmit={() => void submit()}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <FormField label="Función" htmlFor="inv-enabled-on" error={submitted ? errors.enabled : undefined}>
        <RadioGroup value={form.enabled} onValueChange={(v) => set({ enabled: v as "on" | "off" })} className="flex gap-4">
          <label className="flex items-center gap-2 text-sm">
            <RadioGroupItem id="inv-enabled-on" value="on" aria-label="Activadas" /> Activadas
          </label>
          <label className="flex items-center gap-2 text-sm">
            <RadioGroupItem id="inv-enabled-off" value="off" aria-label="Apagadas" /> Apagadas
          </label>
        </RadioGroup>
      </FormField>
      <FormField label="Tope diario por fondo" htmlFor="inv-fund-daily" helpText="Entre 1 y 200 invitaciones por día." error={submitted ? errors.fundDailyMax : undefined}>
        <Input id="inv-fund-daily" type="number" inputMode="numeric" min={1} max={200} step={1} value={form.fundDailyMax} onChange={(e) => set({ fundDailyMax: e.target.value })} className="h-11" />
      </FormField>
      <FormField label="Tope semanal por correo" htmlFor="inv-recipient-weekly" helpText="Entre 1 y 50 invitaciones por semana a un mismo correo." error={submitted ? errors.recipientWeeklyMax : undefined}>
        <Input id="inv-recipient-weekly" type="number" inputMode="numeric" min={1} max={50} step={1} value={form.recipientWeeklyMax} onChange={(e) => set({ recipientWeeklyMax: e.target.value })} className="h-11" />
      </FormField>
      <FormField label="Espera para reenviar (segundos)" htmlFor="inv-cooldown" helpText="Entre 60 y 86400 segundos." error={submitted ? errors.resendCooldown : undefined}>
        <Input id="inv-cooldown" type="number" inputMode="numeric" min={60} max={86400} step={1} value={form.resendCooldown} onChange={(e) => set({ resendCooldown: e.target.value })} className="h-11" />
      </FormField>
      <p role="status" className="text-sm text-muted-foreground">{summary}</p>
      <FormField label="Motivo" htmlFor="inv-settings-reason" helpText={`${REASON_HELP} ${form.reason.trim().length} de ${REASON_MAX}.`} error={submitted ? errors.reason : undefined}>
        <Textarea id="inv-settings-reason" rows={3} value={form.reason} onChange={(e) => set({ reason: e.target.value })} />
      </FormField>
      {serverError && (
        <p role="alert" className="text-sm text-destructive-dark">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
