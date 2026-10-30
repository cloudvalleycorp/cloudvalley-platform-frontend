import { useEffect, useMemo, useState } from "react";
import { Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionCard } from "@/components/SectionCard";
import { LoadingState } from "@/components/LoadingState";
import { FormField } from "@/components/FormField";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import type { NumberFormat } from "@/lib/companySettings";

const FORMATS: { value: NumberFormat; label: string; example: string }[] = [
  { value: "es", label: "Punto para miles y coma para decimales", example: "1.234,56" },
  { value: "en", label: "Coma para miles y punto para decimales", example: "1,234.56" },
];

function browserTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

function timezoneList(extra: (string | null)[]): string[] {
  let all: string[] = [];
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    all = [];
  }
  const set = new Set(all);
  set.add("UTC");
  for (const z of extra) if (z) set.add(z);
  return Array.from(set).sort();
}

export function RegionalSettingsSection() {
  const { settings, isLoading, error, refetch, save, isSaving, canEdit } = useCompanySettings();
  const [format, setFormat] = useState<NumberFormat | null>(null);
  const [timezone, setTimezone] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (settings) {
      setFormat(settings.number_format);
      setTimezone(settings.timezone);
    }
  }, [settings]);

  const suggested = useMemo(browserTimezone, []);
  const zones = useMemo(() => timezoneList([suggested, settings?.timezone ?? null, timezone]), [suggested, settings?.timezone, timezone]);

  const patch = useMemo(() => {
    const p: { number_format?: NumberFormat; timezone?: string } = {};
    if (format && format !== settings?.number_format) p.number_format = format;
    if (timezone && timezone !== settings?.timezone) p.timezone = timezone;
    return p;
  }, [format, timezone, settings]);
  const dirty = Object.keys(patch).length > 0;

  const onSave = async () => {
    setSaveError(null);
    setJustSaved(false);
    try {
      await save(patch);
      setJustSaved(true);
      toast.success("Configuración guardada.");
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "No pudimos guardar la configuración. Probá de nuevo.");
    }
  };

  const title = (
    <span className="inline-flex items-center gap-2">
      <Globe size={14} strokeWidth={1.5} className="text-muted-foreground" />
      Números y huso horario
    </span>
  );
  const description = "Define cómo se leen los números que cargues de ahora en más y en qué huso horario se interpretan las fechas.";

  if (isLoading) {
    return (
      <SectionCard title={title} description={description}>
        <LoadingState label="Cargando la configuración…" />
      </SectionCard>
    );
  }

  if (error || !settings) {
    return (
      <SectionCard title={title} description={description}>
        <div className="space-y-3" role="alert">
          <p className="text-sm text-destructive-dark">
            {error?.message ?? "No pudimos cargar la configuración. Probá de nuevo en un momento."}
          </p>
          <Button variant="outline" onClick={() => refetch()}>
            Reintentar
          </Button>
        </div>
      </SectionCard>
    );
  }

  const disabled = !canEdit || isSaving;
  const showSuggestion = canEdit && !!suggested && timezone !== suggested;

  return (
    <SectionCard title={title} description={description}>
      <div className="space-y-6">
        {!settings.configured && (
          <p className="text-sm text-muted-foreground">
            Todavía no configuraste cómo escribís los números. Podés seguir cargando datos igual: elegí un formato cuando quieras.
          </p>
        )}
        {!canEdit && (
          <p className="text-xs text-muted-foreground">Solo el dueño de la startup puede cambiar esto.</p>
        )}

        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-xs mb-2">Formato de números</legend>
          <RadioGroup
            value={format ?? ""}
            onValueChange={(v) => {
              setFormat(v as NumberFormat);
              setJustSaved(false);
            }}
            disabled={disabled}
          >
            {FORMATS.map((f) => (
              <div key={f.value} className="flex items-center gap-3">
                <RadioGroupItem value={f.value} id={`number-format-${f.value}`} disabled={disabled} />
                <Label htmlFor={`number-format-${f.value}`} className="text-sm font-normal">
                  {f.label}: <span className="tabular-nums text-foreground">{f.example}</span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>

        <FormField
          label="Huso horario"
          htmlFor="company-timezone"
          helpText={settings.timezone ? undefined : "Todavía no elegiste un huso horario."}
        >
          <Select
            value={timezone ?? undefined}
            onValueChange={(v) => {
              setTimezone(v);
              setJustSaved(false);
            }}
            disabled={disabled}
          >
            <SelectTrigger id="company-timezone" aria-label="Huso horario">
              <SelectValue placeholder="Elegí un huso horario" />
            </SelectTrigger>
            <SelectContent>
              {zones.map((z) => (
                <SelectItem key={z} value={z}>
                  {z}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {showSuggestion && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">Tu navegador indica {suggested}.</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setTimezone(suggested);
                  setJustSaved(false);
                }}
              >
                Usar este huso
              </Button>
            </div>
          )}
        </FormField>

        {saveError && (
          <p role="alert" className="text-sm text-destructive-dark">
            {saveError}
          </p>
        )}
        <div aria-live="polite">
          {justSaved && (
            <p className="text-sm text-muted-foreground">
              Configuración guardada. Los valores ya cargados no cambian: el nuevo formato vale para lo que cargues desde ahora.
            </p>
          )}
        </div>

        {canEdit && (
          <div className="flex justify-end">
            <Button onClick={onSave} disabled={!dirty || isSaving}>
              {isSaving ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
