import { useEffect, useState } from "react";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ds";
import { userText } from "@/lib/apiErrors";
import { localHourToUtcHour, utcHourToLocalHour } from "@/lib/sheetsIntegration";
import { FREQUENCY_OPTIONS, frequencyLabel, type SetSyncTargetSettingsRequest, type SyncFrequency, type SyncTarget } from "@/lib/workbookSync";

const SELECT =
  "min-h-btn-lg w-full rounded-btn border border-border-control bg-bg px-3 text-base focus-visible:outline-none focus-visible:shadow-focus";

type SaveResult = { ok: boolean; code?: string; message?: string };

const pad = (n: number) => String(n).padStart(2, "0");

// Frecuencia de la actualización automática de una planilla de Google. La hora se elige en la del dispositivo y se guarda en UTC.
export function ScheduleDialog({
  target,
  open,
  busy,
  onOpenChange,
  onSave,
  onReview,
  onReanalyze,
}: {
  target: SyncTarget | null;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (req: Omit<SetSyncTargetSettingsRequest, "company_id">) => Promise<SaveResult>;
  onReview: () => void;
  onReanalyze?: () => void;
}) {
  const [frequency, setFrequency] = useState<SyncFrequency>("daily");
  const [hour, setHour] = useState(8);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    setFrequency(target.sync_frequency);
    setHour(target.sync_hour_utc != null ? utcHourToLocalHour(target.sync_hour_utc) : 8);
    setError(null);
  }, [open, target]);

  if (!target) return null;

  const submit = async () => {
    setError(null);
    const res = await onSave({
      target_id: target.target_id,
      sync_frequency: frequency,
      ...(frequency === "daily_fixed_hour" ? { sync_hour_utc: localHourToUtcHour(hour) } : {}),
      // Elegir una frecuencia automática la activa; "solo cuando yo lo pida" no programa nada.
      ...(frequency !== "manual" ? { enabled: true } : {}),
    });
    if (res.ok) onOpenChange(false);
    else setError({ code: res.code ?? "unknown", message: res.message ?? "No pudimos guardar la actualización. Prueba de nuevo." });
  };

  return (
    <FormDialog
      size="narrow"
      open={open}
      onOpenChange={onOpenChange}
      title="Actualización automática"
      description="Elige cada cuánto leemos la planilla. Si algo cambia de estructura, la dejamos en revisión y no cargamos nada."
      submitLabel={busy ? "Guardando…" : "Guardar"}
      onSubmit={submit}
      busy={busy}
    >
      <FormField label="Frecuencia" htmlFor="sched-frequency">
        <select id="sched-frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as SyncFrequency)} className={SELECT}>
          {FREQUENCY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </FormField>
      {frequency === "daily_fixed_hour" && (
        <FormField label="Hora" htmlFor="sched-hour" helpText="Usamos la hora de tu dispositivo.">
          <select id="sched-hour" value={hour} onChange={(e) => setHour(Number(e.target.value))} className={SELECT}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {pad(h)}:00
              </option>
            ))}
          </select>
        </FormField>
      )}
      {error?.code === "needs_review_pending" ? (
        <div role="alert" className="space-y-2 rounded-btn border border-warning-border bg-warning-subtle p-3 text-base">
          <p>Antes de programar, revisa los cambios de la planilla.</p>
          <Button type="button" variant="secondary" onClick={onReview}>Revisar cambios</Button>
        </div>
      ) : error?.code === "resync_not_available" && onReanalyze ? (
        <div role="alert" className="space-y-2 rounded-btn border border-warning-border bg-warning-subtle p-3 text-base">
          <p>Para actualizar esta planilla, vuelve a analizarla y confírmala una vez.</p>
          <Button type="button" variant="secondary" onClick={onReanalyze}>Volver a analizar</Button>
        </div>
      ) : error ? (
        <p role="alert" className="text-base text-danger">{userText(error.message)}</p>
      ) : (
        <p className="text-xs text-text-secondary">Ahora: {frequencyLabel(target.sync_frequency).toLowerCase()}.</p>
      )}
    </FormDialog>
  );
}
