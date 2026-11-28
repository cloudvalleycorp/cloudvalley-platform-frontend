import { useEffect, useState } from "react";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { Input } from "@/components/ui/input";
import type { ValueType } from "@/lib/metrics";
import { Button } from "@/components/ui/button";
import {
  CreateMetricError,
  NEW_METRIC_VALUE_TYPES,
  VALUE_TYPE_LABELS,
  validateNewMetric,
  type DuplicateMetric,
  type MetricPreset,
  type NewMetricInput,
} from "@/lib/workbookMetrics";

type Props = {
  open: boolean;
  defaultName: string;
  preset?: MetricPreset;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: NewMetricInput) => Promise<void>;
  // Si ya existe una métrica parecida y se puede cargar, el founder puede elegir esa en vez de crear otra.
  canUseExisting?: (metricId: string) => boolean;
  onUseExisting?: (metricId: string) => void;
};

const SELECT_CLASS =
  "min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Crear una métrica de carga manual sin salir de la conexión de la planilla.
export function NewMetricDialog({ open, defaultName, preset, onOpenChange, onCreate, canUseExisting, onUseExisting }: Props) {
  const [name, setName] = useState(defaultName);
  const [valueType, setValueType] = useState<ValueType>("money");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<DuplicateMetric | null>(null);

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setValueType(preset?.valueType ?? "money");
      setError(null);
      setDuplicate(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultName]);

  const submit = async (confirmDuplicate = false) => {
    const invalid = validateNewMetric({ name, valueType });
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    setDuplicate(null);
    try {
      // La unidad sugerida acompaña al tipo sugerido: si cambió "Qué mide", se usa la unidad de ese tipo.
      const keepUnit = !!preset?.unit && (!preset.valueType || preset.valueType === valueType);
      await onCreate({ name, valueType, ...(keepUnit ? { unit: preset!.unit } : {}), ...(confirmDuplicate ? { confirmDuplicate: true } : {}) });
      onOpenChange(false);
    } catch (e) {
      if (e instanceof CreateMetricError && e.duplicate) setDuplicate(e.duplicate);
      setError(e instanceof CreateMetricError ? e.message : "No pudimos crear la métrica. Prueba de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Crear métrica de carga manual"
      description="Se crea en tu startup y recibe los valores de esta fila de tu planilla."
      submitLabel={busy ? "Creando métrica…" : "Crear métrica"}
      onSubmit={() => submit(false)}
      busy={busy}
    >
      <FormField label="Nombre" htmlFor="nm-name" error={error ?? undefined}>
        <Input
          id="nm-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          autoFocus
          aria-invalid={!!error}
          aria-describedby={error ? "nm-name-error" : undefined}
        />
      </FormField>
      {duplicate && (
        <div role="status" className="space-y-2 rounded-lg border border-border bg-surface p-3">
          <p className="text-sm font-medium">Ya tienes una métrica parecida{duplicate.name ? `: ${duplicate.name}` : ""}.</p>
          <div className="flex flex-wrap gap-2">
            {onUseExisting && (!canUseExisting || canUseExisting(duplicate.metricId)) && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => {
                  onUseExisting(duplicate.metricId);
                  onOpenChange(false);
                }}
              >
                {duplicate.name ? `Usar ${duplicate.name}` : "Usar la existente"}
              </Button>
            )}
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => submit(true)}>
              Crear igual
            </Button>
          </div>
        </div>
      )}
      <FormField label="Qué mide" htmlFor="nm-type" helpText="Dinero se muestra en USD, porcentaje con el signo %, cantidad sin unidad.">
        <select id="nm-type" value={valueType} onChange={(e) => setValueType(e.target.value as ValueType)} className={SELECT_CLASS}>
          {NEW_METRIC_VALUE_TYPES.map((v) => (
            <option key={v} value={v}>
              {VALUE_TYPE_LABELS[v]}
            </option>
          ))}
        </select>
      </FormField>
    </FormDialog>
  );
}
