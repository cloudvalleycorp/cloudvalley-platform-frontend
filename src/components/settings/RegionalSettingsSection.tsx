import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SectionCard } from "@/components/SectionCard";
import { LoadingState } from "@/components/LoadingState";
import { FormField } from "@/components/FormField";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { TimezoneCombobox } from "@/components/settings/TimezoneCombobox";
import type { NumberFormat } from "@/lib/companySettings";
import { SUPPORTED_CURRENCIES } from "@/lib/financialData";

const FORMATS: { value: NumberFormat; label: string; example: string }[] = [
  { value: "es", label: "Punto para miles y coma para decimales", example: "1.234,56" },
  { value: "en", label: "Coma para miles y punto para decimales", example: "1,234.56" },
];

const OWNER_ONLY = "Solo el dueño de la startup puede cambiar esto. Pedíselo a quien creó la cuenta.";

// Nunca se muestra texto crudo del servidor: el mensaje sale de la causa.
function messageFor(err: unknown, action: "cargar" | "guardar"): string {
  const status = (err as { status?: number | null } | null)?.status ?? null;
  if (status === 403) return OWNER_ONLY;
  if (status === 404) return "Esta opción todavía no está disponible.";
  if (status === 401) return "Tu sesión terminó. Iniciá sesión de nuevo.";
  if (status === 400 && err instanceof Error && err.message) return err.message;
  return `No pudimos ${action} tu configuración. Probá de nuevo en un momento.`;
}

function ErrorNote({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-destructive-dark">
      <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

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
  const [baseCurrency, setBaseCurrency] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setFormat(settings.number_format);
      setTimezone(settings.timezone);
      setBaseCurrency(settings.base_currency);
    }
  }, [settings]);

  const suggested = useMemo(browserTimezone, []);
  const zones = useMemo(() => timezoneList([suggested, settings?.timezone ?? null, timezone]), [suggested, settings?.timezone, timezone]);

  const patch = useMemo(() => {
    const p: { number_format?: NumberFormat; timezone?: string; base_currency?: string } = {};
    if (format && format !== settings?.number_format) p.number_format = format;
    if (timezone && timezone !== settings?.timezone) p.timezone = timezone;
    if (baseCurrency && baseCurrency !== settings?.base_currency) p.base_currency = baseCurrency;
    return p;
  }, [format, timezone, baseCurrency, settings]);
  const dirty = Object.keys(patch).length > 0;

  const onSave = async () => {
    setSaveError(null);
    try {
      await save(patch);
      toast.success("Configuración guardada.");
    } catch (e) {
      setSaveError(messageFor(e, "guardar"));
    }
  };

  const title = (
    <span className="inline-flex items-center gap-2">
      <Globe size={14} strokeWidth={1.5} className="text-muted-foreground" />
      Números, huso horario y moneda
    </span>
  );
  const description = "Definí cómo se escriben los números de tu startup, en qué huso horario se interpretan las fechas y cuál es tu moneda base.";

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
        <div className="space-y-3">
          <ErrorNote>{messageFor(error, "cargar")}</ErrorNote>
          <Button variant="outline" className="w-full sm:w-auto" onClick={() => refetch()}>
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
          <p className="text-sm text-muted-foreground">
            Solo el dueño de la startup puede cambiar esto. Pedíselo a la persona que creó la cuenta.
          </p>
        )}

        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-sm font-medium mb-2">Formato de números</legend>
          <RadioGroup
            value={format ?? ""}
            onValueChange={(v) => setFormat(v as NumberFormat)}
            disabled={disabled}
            aria-describedby="number-format-note"
          >
            {FORMATS.map((f) => (
              <div key={f.value} className="flex items-center gap-3 min-h-11">
                <RadioGroupItem value={f.value} id={`number-format-${f.value}`} disabled={disabled} />
                <Label htmlFor={`number-format-${f.value}`} className="text-sm font-normal flex flex-wrap items-baseline gap-x-2">
                  <span className="tabular-nums text-foreground font-medium">{f.example}</span>
                  <span className="text-muted-foreground">{f.label}</span>
                </Label>
              </div>
            ))}
          </RadioGroup>
          <p id="number-format-note" className="text-xs text-muted-foreground">
            Los valores ya cargados no cambian. Los números que cargues a partir de ahora se leen con este formato.
          </p>
        </fieldset>

        <FormField
          label="Huso horario"
          htmlFor="company-timezone"
          helpText={settings.timezone ? undefined : "Todavía no elegiste un huso horario."}
        >
          <TimezoneCombobox
            id="company-timezone"
            value={timezone}
            zones={zones}
            suggested={suggested}
            onChange={setTimezone}
            disabled={disabled}
          />
          {showSuggestion && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">Tu navegador indica {suggested}.</span>
              <Button variant="outline" size="sm" onClick={() => setTimezone(suggested)}>
                Usar este huso
              </Button>
            </div>
          )}
        </FormField>

        <FormField
          label="Moneda base"
          htmlFor="company-base-currency"
          helpText={settings.base_currency ? "Se propone al cargar valores de dinero. Podés elegir otra en cada valor." : "Todavía no elegiste una moneda base."}
        >
          <select
            id="company-base-currency"
            value={baseCurrency ?? ""}
            disabled={disabled}
            onChange={(e) => setBaseCurrency(e.target.value || null)}
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-48"
          >
            <option value="">Sin elegir</option>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FormField>

        {saveError && <ErrorNote>{saveError}</ErrorNote>}

        {canEdit && (
          <div className="flex items-center justify-end gap-3">
            {!dirty && !isSaving && <span className="text-xs text-muted-foreground">Sin cambios</span>}
            <Button onClick={onSave} disabled={!dirty || isSaving}>
              {isSaving ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
