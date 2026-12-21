import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Card } from "@/components/ds";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { CurrencyCombobox } from "@/components/settings/CurrencyCombobox";
import { NumberFormatChoice } from "@/components/settings/NumberFormatChoice";
import { ErrorNote } from "@/components/settings/RegionalSettingsSection";
import styles from "@/components/settings/regional.module.css";
import { TimezoneCombobox } from "@/components/settings/TimezoneCombobox";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { cn } from "@/lib/utils";
import { useReadOnly } from "@/hooks/useReadOnly";
import { useStartup } from "@/hooks/useStartup";
import { saveFailure, type NumberFormat, type SaveFailure } from "@/lib/companySettings";
import { PLAN_READ_ONLY_CODE } from "@/lib/readOnly";
import { suggestCurrency } from "@/lib/currencies";
import { FORMAT_PREVIEW, suggestNumberFormat, suggestTimezone } from "@/lib/onboardingRegion";

const CURRENCY_HELP = "Se propone al cargar valores de dinero. Puedes elegir otra en cada valor.";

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

/**
 * Pide los datos regionales (D74, D197) y, si faltan, la etapa y el modelo de negocio (spec 6.12) que le faltan a la startup.
 * Los datos regionales se confirman aquí mismo, con los controles del paso 2 del onboarding y solo los que faltan.
 * Va aparte de la guía de primeros pasos: "Ocultar guía" no la esconde. Se muestra solo al dueño
 * mientras el servidor diga que falta algo (`missing`), no según `configured`.
 * Nada se guarda sin que la persona lo confirme: el formato y la moneda empiezan sin elegir.
 */
export function CompleteSettingsCard({ isOwner }: { isOwner: boolean }) {
  const { settings, isLoading, error, refetch, save, isSaving } = useCompanySettings();
  const { startup } = useStartup();
  const ro = useReadOnly();
  const suggestedZone = useMemo(suggestTimezone, []);
  const suggestedFormat = useMemo(() => suggestNumberFormat(), []);
  const [timezone, setTimezone] = useState<string | null>(suggestedZone);
  const [format, setFormat] = useState<NumberFormat | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<SaveFailure | null>(null);
  const zones = useMemo(() => timezoneList([suggestedZone, timezone]), [suggestedZone, timezone]);

  if (!isOwner || isLoading) return null;
  if (error) {
    const status = (error as { status?: number | null }).status ?? null;
    // Un 401 ya lleva a login y un 403 no es un caso del dueño: ninguno es "no falta nada" ni vale un aviso.
    if (status === 401 || status === 403) return null;
    return (
      <Card>
        <LoadError what="la configuración de tu startup" status={status} onRetry={() => void refetch()} bordered={false} className="p-0" />
      </Card>
    );
  }
  if (!settings) return null;
  // Etapa y modelo solo se piden al dueño y solo cuando la ficha ya cargó (sin ficha no se sabe qué falta).
  const profileMissing = startup ? !startup.stage || !startup.business_model : false;
  const needsTz = settings.missing.includes("timezone");
  const needsFormat = settings.missing.includes("number_format");
  const needsCurrency = settings.missing.includes("base_currency");
  const hasRegional = needsTz || needsFormat || needsCurrency;
  if (!hasRegional && !profileMissing) return null;

  // La moneda sugerida sale del huso elegido aquí o, si ya estaba guardado, del guardado.
  const effectiveZone = needsTz ? timezone : settings.timezone;
  const currencySuggestion = suggestCurrency({ timezone: effectiveZone });
  const disabled = isSaving || ro.readOnly;

  // Primer requisito que falta, en el orden visual de los controles: formato, huso y moneda.
  const requirement =
    needsFormat && !format
      ? "Elige cómo escribes los números para confirmar."
      : needsTz && !timezone
        ? "Elige tu huso horario para confirmar."
        : needsCurrency && !currency
          ? "Elige tu moneda base para confirmar."
          : null;

  const onlyCurrency = needsCurrency && !needsTz && !needsFormat;
  const title = onlyCurrency ? "Falta tu moneda base" : "Confirma cómo se leen tus cifras";
  // Con solo la moneda, la ayuda va junto al campo y no se repite arriba.
  const intro = onlyCurrency
    ? null
    : !suggestedZone && !suggestedFormat
      ? "Puedes cambiarlo después en Ajustes."
      : "Lo propone tu navegador. Puedes cambiarlo después en Ajustes.";
  // "Cámbialo si estás de viaje" solo cuando lo elegido es lo detectado y se puede editar.
  const zoneHelp =
    suggestedZone && timezone === suggestedZone && !disabled
      ? "Lo detectó tu navegador. Cámbialo si estás de viaje."
      : undefined;

  // Se decide al renderizar: tras un 403 de solo lectura la explicación bajo el botón ya lo dice y la alerta sobra.
  const shownError = saveErr?.code === PLAN_READ_ONLY_CODE && ro.readOnly ? null : (saveErr?.msg ?? null);
  const reason = ro.readOnly && ro.explanation ? ro.explanation : requirement;

  const onConfirm = async () => {
    if (requirement || disabled) return;
    setSaveErr(null);
    try {
      // Solo viaja lo que faltaba: lo ya guardado no se sobrescribe.
      await save({
        ...(needsTz && timezone ? { timezone } : {}),
        ...(needsFormat && format ? { number_format: format } : {}),
        ...(needsCurrency && currency ? { base_currency: currency } : {}),
      });
      toast.success("Configuración guardada.");
    } catch (e) {
      setSaveErr(saveFailure(e));
    }
  };

  return (
    <Card aria-label="Configuración pendiente">
      <div className="flex flex-col gap-4">

        {profileMissing && (
          <div data-zone="profile" className={cn("flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between", hasRegional && "border-b border-border pb-6")}>
            <p className="text-base font-medium text-text">Falta tu etapa y modelo de negocio.</p>
            <Button asChild variant="secondary" size="sm">
              <Link to="/onboarding?paso=1&next=%2Fdashboard">Completar perfil</Link>
            </Button>
          </div>
        )}
        {hasRegional && (
          <div data-zone="regional" className="flex flex-col gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <Settings2 className={`${styles.icon} mt-1 text-text-secondary`} aria-hidden="true" />
              <div className="min-w-0">
                <p data-testid="cs-title" className="text-md font-medium text-text text-balance">{title}</p>
                {intro && <p className="text-base text-text-secondary">{intro}</p>}
              </div>
            </div>

            {needsFormat && (
              <fieldset className="space-y-2">
                <legend className="text-base font-medium mb-1">Formato de números</legend>
                {!suggestedFormat && <p className="text-xs text-text-secondary">No pudimos deducirlo de tu navegador. Elige cómo escribes los números.</p>}
                <NumberFormatChoice idPrefix="cs-format" value={format} suggested={suggestedFormat} onChange={setFormat} disabled={disabled} />
              </fieldset>
            )}

            {needsTz && (
              <FormField label="Huso horario" htmlFor="cs-timezone" helpText={zoneHelp}>
                <TimezoneCombobox id="cs-timezone" value={timezone} zones={zones} suggested={suggestedZone} onChange={setTimezone} disabled={disabled} />
              </FormField>
            )}

            {needsCurrency && (
              <FormField label="Moneda base" htmlFor="cs-currency" helpText={CURRENCY_HELP}>
                <CurrencyCombobox
                  id="cs-currency"
                  label="Moneda base"
                  placeholder="Elige tu moneda"
                  value={currency}
                  suggested={currencySuggestion}
                  onChange={setCurrency}
                  disabled={disabled}
                />
              </FormField>
            )}

            {shownError && <ErrorNote>{shownError}</ErrorNote>}

            <div className="space-y-2">
              <Button variant="primary" size="md" onClick={() => void onConfirm()} disabled={!!requirement || disabled} aria-describedby={reason ? "cs-reason" : undefined}>
                {isSaving ? "Guardando…" : "Confirmar"}
              </Button>
              {reason && (
                <p id="cs-reason" className="text-xs text-text-secondary">
                  {reason}
                </p>
              )}
            </div>
          </div>
        )}

      </div>
    </Card>
  );
}
