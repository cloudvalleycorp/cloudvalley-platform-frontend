import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/SectionCard";
import { LoadingState } from "@/components/LoadingState";
import { FormField } from "@/components/FormField";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { TimezoneCombobox, timezoneLabel } from "@/components/settings/TimezoneCombobox";
import styles from "./regional.module.css";
import { invalidMessage, saveFailure, type NumberFormat, type SaveFailure } from "@/lib/companySettings";
import { NumberFormatChoice } from "@/components/settings/NumberFormatChoice";
import { CurrencyCombobox } from "@/components/settings/CurrencyCombobox";
import { suggestCurrency } from "@/lib/currencies";

const OWNER_ONLY = "Solo el dueño de la startup puede cambiar esto. Pídeselo a quien creó la cuenta.";

// Nunca se muestra texto crudo del servidor: el mensaje sale de la causa.
function messageFor(err: unknown, action: "cargar" | "guardar"): string {
  const status = (err as { status?: number | null } | null)?.status ?? null;
  if (status === 403) return OWNER_ONLY;
  if (status === 404) return "Esta opción todavía no está disponible.";
  if (status === 401) return "Tu sesión terminó. Inicia sesión de nuevo.";
  if (status === 400) return invalidMessage((err as { field?: string } | null)?.field);
  return `No pudimos ${action} tu configuración. Prueba de nuevo en un momento.`;
}

export function ErrorNote({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-base text-danger">
      <AlertCircle className={`${styles.icon} mt-1`} aria-hidden />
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
  const [saveFail, setSaveFail] = useState<SaveFailure | null>(null);

  useEffect(() => {
    if (settings) {
      setFormat(settings.number_format);
      setTimezone(settings.timezone);
      setBaseCurrency(settings.base_currency);
    }
  }, [settings]);

  const suggested = useMemo(browserTimezone, []);
  // Sugerencia de moneda por el huso elegido (o la región del navegador si no hay huso); solo se ofrece primero.
  const currencySuggestion = useMemo(() => suggestCurrency({ timezone }), [timezone]);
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
    setSaveFail(null);
    try {
      await save(patch);
      toast.success("Configuración guardada.");
    } catch (e) {
      setSaveFail(saveFailure(e));
    }
  };

  const title = (
    <span className="inline-flex items-center gap-2">
      <Globe className={`${styles.icon} text-text-secondary`} aria-hidden />
      Números, huso horario y moneda
    </span>
  );
  const description = "Define cómo se escriben los números de tu startup, en qué huso horario se interpretan las fechas y cuál es tu moneda base.";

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
          <p className="text-base text-text-secondary">
            Todavía no configuraste cómo escribes los números. Puedes seguir cargando datos igual: elige un formato cuando quieras.
          </p>
        )}
        {!canEdit && (
          <p className="text-base text-text-secondary">
            Solo el dueño de la startup puede cambiar esto. Pídeselo a la persona que creó la cuenta.
          </p>
        )}

        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-base font-medium mb-2">Formato de números</legend>
          <NumberFormatChoice idPrefix="number-format" value={format} suggested={null} onChange={(v) => { setSaveFail(null); setFormat(v); }} disabled={disabled} describedBy="number-format-note" />
          <p id="number-format-note" className="text-xs text-text-secondary text-pretty">
            Los valores ya cargados no cambian. Los números que cargues a partir de ahora se leen con este formato.
          </p>
        </fieldset>

        <FormField
          label="Huso horario"
          htmlFor="company-timezone"
          helpText={suggested && timezone === suggested && canEdit ? "Lo detectó tu navegador. Cámbialo si estás de viaje." : undefined}
        >
          <TimezoneCombobox
            id="company-timezone"
            value={timezone}
            zones={zones}
            suggested={suggested}
            onChange={(v) => { setSaveFail(null); setTimezone(v); }}
            disabled={disabled}
          />
          {showSuggestion && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span data-testid="browser-zone-note" className="min-w-0 basis-full break-words text-xs text-text-secondary">
                Tu navegador indica {timezoneLabel(suggested)}.
              </span>
              <Button variant="outline" size="sm" onClick={() => setTimezone(suggested)}>
                Usar este huso
              </Button>
            </div>
          )}
        </FormField>

        <FormField
          label="Moneda base"
          htmlFor="company-base-currency"
          helpText="Se propone al cargar valores de dinero. Puedes elegir otra en cada valor."
        >
          <CurrencyCombobox
            id="company-base-currency"
            label="Moneda base"
            placeholder="Elige tu moneda"
            value={baseCurrency}
            suggested={currencySuggestion}
            onChange={(v) => { setSaveFail(null); setBaseCurrency(v); }}
            disabled={disabled}
          />
        </FormField>

        {saveFail?.msg && <ErrorNote>{saveFail.msg}</ErrorNote>}

        {canEdit && (
          <div className="flex items-center justify-end gap-3">
            {!dirty && !isSaving && <span className="text-xs text-text-secondary">Sin cambios</span>}
            <Button onClick={onSave} disabled={!dirty || isSaving}>
              {isSaving ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
