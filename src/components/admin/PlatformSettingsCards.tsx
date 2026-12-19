import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SectionCard } from "@/components/SectionCard";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { fetchAdminSetting, postManagePlans } from "@/lib/plans";
import {
  buildAiGlobalPayload,
  buildPilotPayload,
  buildSeatSettingsPayload,
  centsToUsdInput,
  formatUsdFromCents,
  formatUsdFromMicro,
  isPayloadError,
  microToUsdInput,
  usdToCents,
  usdToMicro,
  type AiGlobalSettings,
  type PilotSettings,
  type SeatSettings,
} from "@/lib/platformSettings";

// Ajustes globales de la pantalla "Ajustes de la plataforma" (solo admin). Cada escritura pide motivo y queda auditada en el servidor.
// El formulario pide lo que el servidor guarda; un valor vacío conserva el vigente (lo que el contrato permite).

/** Escribe con el motivo y devuelve el mensaje de error (o null si salió bien). El servidor es la autoridad. */
async function save(payload: Record<string, unknown> | { error: string }, reason: string, invalidate: () => void, doneMessage: string): Promise<string | null> {
  if (isPayloadError(payload)) return payload.error;
  const result = await postManagePlans({ ...payload, reason });
  if (!result.ok) return result.message;
  invalidate();
  toast.success(doneMessage);
  return null;
}

function SettingShell({ title, description, loading, error, onRetry, status, action, children }: {
  title: string;
  description: string;
  loading: boolean;
  error: boolean;
  status: number | null;
  onRetry: () => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <SectionCard padding="sm" title={title} description={description} action={action}>
      {loading ? (
        <LoadingCard lines={2} />
      ) : error ? (
        <LoadError what={`los ajustes de ${title.toLowerCase()}`} status={status} onRetry={onRetry} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : (
        children
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Período mínimo de la cobertura
// ---------------------------------------------------------------------------

export function SeatSettingsCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-seat-settings"], queryFn: () => fetchAdminSetting<SeatSettings>("seat_settings"), retry: retryUnlessClientError });
  const [editing, setEditing] = useState(false);
  const [months, setMonths] = useState("");
  const data = q.data;
  const text = !data
    ? ""
    : data.valid === false
      ? "El valor guardado no es válido. Mientras no lo corrijas, los fondos no pueden asignar cobertura Premium."
      : `${data.min_months} ${data.min_months === 1 ? "mes" : "meses"}${data.configured ? "" : ". Aún no cargaste un valor: se usa el predeterminado"}`;

  return (
    <SettingShell
      title="Período mínimo de la cobertura Premium"
      description="Tiempo que una cobertura Premium asignada no se puede quitar. Lo cuenta el servidor desde que el fondo la asigna. Un cambio aplica a las coberturas Premium que se asignen desde ahora."
      loading={q.isLoading}
      error={q.isError || !data}
      status={errorStatus(q.error)}
      onRetry={() => void q.refetch()}
      action={
        <Button size="sm" variant="secondary" onClick={() => { setMonths(data?.min_months ? String(data.min_months) : ""); setEditing(true); }} disabled={!data} aria-label="Editar el período mínimo de la cobertura Premium">
          <Pencil size={14} aria-hidden="true" /> Editar
        </Button>
      }
    >
      <p className="text-base text-text" data-testid="seat-min-months">{text}</p>
      {editing && (
        <ReasonDialog
          size="narrow"
          idPrefix="seat-settings"
          title="Período mínimo de la cobertura Premium"
          description="Meses entre 1 y 12. El cambio queda registrado con tu motivo."
          submitLabel="Guardar"
          onClose={() => setEditing(false)}
          onSubmit={async (reason) => {
            const err = await save(buildSeatSettingsPayload(months, reason), reason, () => void qc.invalidateQueries({ queryKey: ["admin-seat-settings"] }), "Período mínimo guardado.");
            if (!err) setEditing(false);
            return err;
          }}
        >
          <FormField label="Meses" htmlFor="seat-min-months-input">
            <Input id="seat-min-months-input" type="number" inputMode="numeric" min={1} max={12} step={1} value={months} onChange={(e) => setMonths(e.target.value)} />
          </FormField>
        </ReasonDialog>
      )}
    </SettingShell>
  );
}

// ---------------------------------------------------------------------------
// Límite total de conexiones
// ---------------------------------------------------------------------------

export function PilotSettingsCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-pilot"], queryFn: () => fetchAdminSetting<PilotSettings>("pilot"), retry: retryUnlessClientError });
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ total: "" });
  const data = q.data;

  return (
    <SettingShell
      title="Límite total de conexiones"
      description="Máximo de startups que pueden conectar todos los fondos juntos (suma de los topes de cada fondo). Si al subir el tope de un fondo se pasa este límite, no se guarda. Bajarlo no desconecta a nadie: solo impide nuevos aumentos."
      loading={q.isLoading}
      error={q.isError || !data}
      status={errorStatus(q.error)}
      onRetry={() => void q.refetch()}
      action={
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setForm({ total: String(data?.max_fund_connection_cap_total ?? "") });
            setEditing(true);
          }}
          disabled={!data}
          aria-label="Editar el límite total de conexiones"
        >
          <Pencil size={14} aria-hidden="true" /> Editar
        </Button>
      }
    >
      {data && (
        <dl className="text-base space-y-1" data-testid="pilot-values">
          <div className="flex gap-2">
            <dt className="text-text-secondary">Suma de topes de los fondos activos:</dt>
            <dd className="text-text">{data.current_total === null || data.current_total === undefined ? "sin dato" : data.current_total} de {data.max_fund_connection_cap_total}</dd>
          </div>
          {!data.configured && <p className="text-xs text-text-secondary">Aún no cargaste un valor: se usa el predeterminado.</p>}
        </dl>
      )}
      {editing && (
        <ReasonDialog
          size="narrow"
          idPrefix="pilot"
          title="Límite total de conexiones"
          description="El cambio queda registrado con tu motivo. "
          submitLabel="Guardar"
          onClose={() => setEditing(false)}
          onSubmit={async (reason) => {
            const err = await save(buildPilotPayload(form, reason), reason, () => void qc.invalidateQueries({ queryKey: ["admin-pilot"] }), "Límite guardado.");
            if (!err) setEditing(false);
            return err;
          }}
        >
          <FormField label="Máximo de conexiones entre todos los fondos" htmlFor="pilot-total" helpText="Entre 0 y 1.000.000.">
            <Input id="pilot-total" type="number" inputMode="numeric" min={0} step={1} value={form.total} onChange={(e) => setForm((f) => ({ ...f, total: e.target.value }))} />
          </FormField>
        </ReasonDialog>
      )}
    </SettingShell>
  );
}

// ---------------------------------------------------------------------------
// Tope global de IA
// ---------------------------------------------------------------------------

export function AiGlobalCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-ai-global"], queryFn: () => fetchAdminSetting<AiGlobalSettings>("ai_global"), retry: retryUnlessClientError });
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<{ enforce: "on" | "off" | ""; cap: string; cost: string }>({ enforce: "", cap: "", cost: "" });
  const data = q.data;
  const capUnits = usdToCents(form.cap);
  const costUnits = usdToMicro(form.cost);

  return (
    <SettingShell
      title="Tope global de IA"
      description="Límite de gasto de IA de toda la plataforma. Nace apagado."
      loading={q.isLoading}
      error={q.isError || !data}
      status={errorStatus(q.error)}
      onRetry={() => void q.refetch()}
      action={
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setForm({ enforce: data?.enforce ? "on" : "off", cap: data?.monthly_cap_usd_cents != null ? centsToUsdInput(data.monthly_cap_usd_cents) : "", cost: data?.usd_per_credit_micro != null ? microToUsdInput(data.usd_per_credit_micro) : "" });
            setEditing(true);
          }}
          disabled={!data}
          aria-label="Editar el tope global de IA"
        >
          <Pencil size={14} aria-hidden="true" /> Editar
        </Button>
      }
    >
      {data && (
        <div className="space-y-2" data-testid="ai-global-values">
          <p className="text-base text-text">Estado: {data.enforce ? (data.effective ? "encendido" : "guardado, no activo") : "apagado"}.</p>
          {data.enforce && !data.effective && <p className="text-xs text-text-secondary">La IA todavía no lee este tope, así que no corta el consumo.</p>}
          <p className="text-base text-text">
            Tope mensual: {data.monthly_cap_usd_cents == null ? "sin cargar" : formatUsdFromCents(data.monthly_cap_usd_cents)}. Costo por consulta:{" "}
            {data.usd_per_credit_micro == null ? "sin cargar" : formatUsdFromMicro(data.usd_per_credit_micro)}.
          </p>
        </div>
      )}
      {editing && (
        <ReasonDialog
          size="regular"
          idPrefix="ai-global"
          title="Tope global de IA"
          description="Para encenderlo hay que cargar el tope mensual y el costo por consulta. El cambio queda registrado con tu motivo."
          submitLabel="Guardar"
          onClose={() => setEditing(false)}
          onSubmit={async (reason) => {
            const err = await save(buildAiGlobalPayload(form, reason), reason, () => void qc.invalidateQueries({ queryKey: ["admin-ai-global"] }), "Tope global de IA guardado.");
            if (!err) setEditing(false);
            return err;
          }}
        >
          <FormField label="Estado" htmlFor="ai-global-on">
            <RadioGroup value={form.enforce} onValueChange={(v) => setForm((f) => ({ ...f, enforce: v as "on" | "off" }))} className="flex gap-4">
              <label className="flex items-center gap-2 text-base"><RadioGroupItem id="ai-global-on" value="on" aria-label="Encendido" /> Encendido</label>
              <label className="flex items-center gap-2 text-base"><RadioGroupItem id="ai-global-off" value="off" aria-label="Apagado" /> Apagado</label>
            </RadioGroup>
          </FormField>
          <FormField
            label="Tope mensual (dólares)"
            htmlFor="ai-global-cap"
            helpText={
              capUnits !== null && !Number.isNaN(capUnits)
                ? `Se guarda como ${capUnits.toLocaleString("es-AR")} centavos de USD.`
                : "En dólares, con hasta 2 decimales. Vacío conserva el valor actual."
            }
          >
            <Input id="ai-global-cap" type="text" inputMode="decimal" value={form.cap} onChange={(e) => setForm((f) => ({ ...f, cap: e.target.value }))} />
          </FormField>
          <FormField
            label="Costo por consulta (dólares)"
            htmlFor="ai-global-cost"
            helpText={
              costUnits !== null && !Number.isNaN(costUnits)
                ? `Se guarda como ${costUnits.toLocaleString("es-AR")} micro-USD.`
                : "En dólares, con hasta 6 decimales (por ejemplo 0,015). Vacío conserva el valor actual."
            }
          >
            <Input id="ai-global-cost" type="text" inputMode="decimal" value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))} />
          </FormField>
        </ReasonDialog>
      )}
    </SettingShell>
  );
}
