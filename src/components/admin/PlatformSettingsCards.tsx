import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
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

// Ajustes globales de la pantalla "Planes y cobros" (solo admin). Cada escritura pide motivo y queda auditada en el servidor.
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
// Período mínimo del seat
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
      ? "El valor guardado no es válido. Mientras no lo corrijas, los fondos no pueden asignar seats."
      : `${data.min_months} ${data.min_months === 1 ? "mes" : "meses"}${data.configured ? "" : " (valor por defecto: todavía no se cargó uno)"}`;

  return (
    <SettingShell
      title="Período mínimo del seat"
      description="Tiempo que un seat asignado no se puede liberar. Lo cuenta el servidor desde que el fondo lo asigna. Un cambio aplica a los seats que se asignen desde ahora."
      loading={q.isLoading}
      error={q.isError || !data}
      status={errorStatus(q.error)}
      onRetry={() => void q.refetch()}
      action={
        <Button size="sm" variant="outline" onClick={() => { setMonths(data?.min_months ? String(data.min_months) : ""); setEditing(true); }} disabled={!data} aria-label="Editar el período mínimo del seat">
          <Pencil size={14} aria-hidden="true" /> Editar
        </Button>
      }
    >
      <p className="text-sm text-foreground" data-testid="seat-min-months">{text}</p>
      {editing && (
        <ReasonDialog
          idPrefix="seat-settings"
          title="Período mínimo del seat"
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
            <Input id="seat-min-months-input" type="number" inputMode="numeric" min={1} max={12} step={1} value={months} onChange={(e) => setMonths(e.target.value)} className="h-11" />
          </FormField>
        </ReasonDialog>
      )}
    </SettingShell>
  );
}

// ---------------------------------------------------------------------------
// Válvula de startups
// ---------------------------------------------------------------------------

export function PilotSettingsCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-pilot"], queryFn: () => fetchAdminSetting<PilotSettings>("pilot"), retry: retryUnlessClientError });
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ total: "", linkUses: "" });
  const data = q.data;

  return (
    <SettingShell
      title="Válvula de startups"
      description="Tope de la suma de los topes de conexión de todos los fondos activos. Si subes el tope de un fondo por encima, el servidor lo rechaza. Bajar este límite no desconecta a nadie: solo frena los aumentos."
      loading={q.isLoading}
      error={q.isError || !data}
      status={errorStatus(q.error)}
      onRetry={() => void q.refetch()}
      action={
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setForm({ total: String(data?.max_fund_connection_cap_total ?? ""), linkUses: String(data?.max_link_uses ?? "") });
            setEditing(true);
          }}
          disabled={!data}
          aria-label="Editar la válvula de startups"
        >
          <Pencil size={14} aria-hidden="true" /> Editar
        </Button>
      }
    >
      {data && (
        <dl className="text-sm space-y-1" data-testid="pilot-values">
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Suma de topes de los fondos activos:</dt>
            <dd className="text-foreground">{data.current_total === null || data.current_total === undefined ? "sin dato" : data.current_total} de {data.max_fund_connection_cap_total}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Techo de usos de un enlace:</dt>
            <dd className="text-foreground">{data.max_link_uses}</dd>
          </div>
          {!data.configured && <p className="text-xs text-muted-foreground">Valores por defecto: todavía no se cargaron.</p>}
        </dl>
      )}
      {editing && (
        <ReasonDialog
          idPrefix="pilot"
          title="Válvula de startups"
          description="El cambio queda registrado con tu motivo. Un campo vacío conserva su valor actual."
          submitLabel="Guardar"
          onClose={() => setEditing(false)}
          onSubmit={async (reason) => {
            const err = await save(buildPilotPayload(form, reason), reason, () => void qc.invalidateQueries({ queryKey: ["admin-pilot"] }), "Válvula guardada.");
            if (!err) setEditing(false);
            return err;
          }}
        >
          <FormField label="Tope de la suma de topes de los fondos" htmlFor="pilot-total" helpText="Entre 0 y 1.000.000.">
            <Input id="pilot-total" type="number" inputMode="numeric" min={0} step={1} value={form.total} onChange={(e) => setForm((f) => ({ ...f, total: e.target.value }))} className="h-11" />
          </FormField>
          <FormField label="Techo de usos de un enlace" htmlFor="pilot-uses" helpText="Entre 1 y 10.000.">
            <Input id="pilot-uses" type="number" inputMode="numeric" min={1} step={1} value={form.linkUses} onChange={(e) => setForm((f) => ({ ...f, linkUses: e.target.value }))} className="h-11" />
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
          variant="outline"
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
          <p className="text-sm text-foreground">
            Estado: {data.enforce ? "encendido" : "apagado"}.
            {!data.effective && (
              <span className="ml-2 inline-block rounded-full border border-border bg-surface px-2 py-0.5 text-xs text-muted-foreground">Sin efecto todavía</span>
            )}
          </p>
          {!data.effective && <p className="text-xs text-muted-foreground">Puedes cargar los valores, pero la IA todavía no los lee: no corta ningún consumo.</p>}
          <p className="text-sm text-foreground">
            Tope mensual: {data.monthly_cap_usd_cents == null ? "sin cargar" : formatUsdFromCents(data.monthly_cap_usd_cents)}. Costo por crédito:{" "}
            {data.usd_per_credit_micro == null ? "sin cargar" : formatUsdFromMicro(data.usd_per_credit_micro)}.
          </p>
        </div>
      )}
      {editing && (
        <ReasonDialog
          idPrefix="ai-global"
          title="Tope global de IA"
          description="Para encenderlo hay que cargar el tope mensual y el costo por crédito. El cambio queda registrado con tu motivo."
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
              <label className="flex items-center gap-2 text-sm"><RadioGroupItem id="ai-global-on" value="on" aria-label="Encendido" /> Encendido</label>
              <label className="flex items-center gap-2 text-sm"><RadioGroupItem id="ai-global-off" value="off" aria-label="Apagado" /> Apagado</label>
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
            <Input id="ai-global-cap" type="text" inputMode="decimal" value={form.cap} onChange={(e) => setForm((f) => ({ ...f, cap: e.target.value }))} className="h-11" />
          </FormField>
          <FormField
            label="Costo por crédito (dólares)"
            htmlFor="ai-global-cost"
            helpText={
              costUnits !== null && !Number.isNaN(costUnits)
                ? `Se guarda como ${costUnits.toLocaleString("es-AR")} micro-USD.`
                : "En dólares, con hasta 6 decimales (por ejemplo 0,015). Vacío conserva el valor actual."
            }
          >
            <Input id="ai-global-cost" type="text" inputMode="decimal" value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))} className="h-11" />
          </FormField>
        </ReasonDialog>
      )}
    </SettingShell>
  );
}
