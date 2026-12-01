import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useStartup } from "@/hooks/useStartup";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { useUrlState } from "@/hooks/useUrlState";
import { ActionLink, Button, SelectField, TextField } from "@/components/ds";
import { AuthShell, AuthTitle, AuthLinks } from "@/components/brand/AuthShell";
import { StepActions } from "@/components/onboarding/StepActions";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { LoginRedirect } from "@/components/LoginRedirect";
import { FormField } from "@/components/FormField";
import { TimezoneCombobox } from "@/components/settings/TimezoneCombobox";
import { MANAGE_COMPANIES_URL } from "@/lib/membership";
import { saveOwnName } from "@/lib/ownName";
import { redirectToLogin, safeInternalPath } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { CurrencyCombobox } from "@/components/settings/CurrencyCombobox";
import type { NumberFormat } from "@/lib/companySettings";
import { FORMAT_PREVIEW, suggestCurrency, suggestNumberFormat, suggestTimezone } from "@/lib/onboardingRegion";
import { markOnboardingSkipped } from "@/lib/onboardingState";

const STEPS = ["1", "2", "3"] as const;
type Step = (typeof STEPS)[number];

const STAGES = [
  { id: "pre_seed", label: "Pre-Seed" },
  { id: "seed", label: "Seed" },
  { id: "series_a", label: "Serie A" },
];
const MODELS = [
  { id: "saas", label: "SaaS" },
  { id: "marketplace", label: "Marketplace" },
  { id: "ecommerce", label: "E-commerce" },
  { id: "b2b_services", label: "B2B Services" },
  { id: "consumer", label: "Consumer" },
  { id: "other", label: "Otro" },
];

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

function ErrorNote({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-base text-danger">
      <AlertCircle size={16} strokeWidth={1.5} className="mt-1 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/**
 * Onboarding de todo founder dueño (D74, spec 6.12). La startup ya existe (D108): aquí solo se completa su perfil. Tres pantallas:
 * 1) tu nombre y el perfil de la startup: industria, y etapa y modelo cuando faltan,
 * 2) huso, formato de números y moneda (se puede dejar para después),
 * 3) la acción que cuenta: cargar el primer dato. Ningún paso bloquea la carga (D63).
 * El paso vive en la URL (?paso=): recargar lo conserva y Atrás vuelve al anterior. Sin ?paso=, al entrar se salta lo que ya está completo.
 */
export function OwnerOnboarding() {
  const { user, loading: authLoading, role, isOrgViewer, isAdmin, company_id, company_name, is_owner, full_name, user_id, email, refreshSession } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useUrlState<Step>("paso", "1", { allowed: STEPS });
  const { startup, loading: startupLoading } = useStartup();
  const { settings, isLoading: settingsLoading, error: settingsError, refetch, save, isSaving } = useCompanySettings();

  const next = safeInternalPath(searchParams.get("next"));
  const asked = useRef(searchParams.has("paso"));
  const [landed, setLanded] = useState(false);
  const exitTo = next ?? "/dashboard";

  // Paso 1
  const [name, setName] = useState("");
  const [stage, setStage] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Paso 2
  const suggestedZone = useMemo(suggestTimezone, []);
  const suggestedFormat = useMemo(() => suggestNumberFormat(), []);
  const [timezone, setTimezone] = useState<string | null>(suggestedZone);
  const [format, setFormat] = useState<NumberFormat | null>(null);
  const [currency, setCurrency] = useState<string>(() => suggestCurrency(suggestedZone) ?? "");

  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (seeded || !company_id || startupLoading) return;
    setSeeded(true);
    if (startup) {
      setName(startup.name ?? "");
    }
  }, [seeded, company_id, startup, startupLoading]);

  // Al entrar sin ?paso=: con todo completo se sale; con el perfil completo se salta al paso 2. Con ?paso= se respeta (retomar).
  const profileDone = !!startup && !!startup.stage && !!startup.business_model;
  useEffect(() => {
    if (landed || !company_id || startupLoading || settingsLoading || !startup || !settings) return;
    if (!asked.current) {
      if (profileDone && settings.missing.length === 0) {
        navigate(exitTo, { replace: true });
        return;
      }
      if (profileDone) setStep("2", { replace: true });
    }
    setLanded(true);
  }, [landed, company_id, startupLoading, settingsLoading, startup, settings, profileDone, navigate, exitTo, setStep]);
  useEffect(() => {
    if (!settings) return;
    // Lo ya guardado manda sobre las sugerencias.
    if (settings.timezone) setTimezone(settings.timezone);
    if (settings.number_format) setFormat(settings.number_format);
    if (settings.base_currency) setCurrency(settings.base_currency);
  }, [settings]);
  const zones = useMemo(() => timezoneList([suggestedZone, timezone]), [suggestedZone, timezone]);

  if (authLoading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (isOrgViewer) return <Navigate to="/portfolio" replace />;
  if (isAdmin || role !== "user") return <Navigate to="/" replace />;
  // D108: no hay alta de startup por autoservicio. Sin startup, se va a la pantalla sin organización.
  if (!company_id) return <Navigate to="/dashboard" replace />;
  // Quien entró por invitación como miembro no es dueño: no pasa por el alta de dueño.
  if (company_id && !is_owner) return <Navigate to="/dashboard" replace />;

  if (startupLoading || settingsLoading) return <LoadingState variant="fullScreen" />;
  if (settingsError || !settings) {
    return (
      <AuthShell>
        <BrandHeader />
        <div>
          <LoadError
            what="la configuración de tu startup"
            status={(settingsError as { status?: number | null } | null)?.status ?? null}
            onRetry={() => void refetch()}
          />
        </div>
      </AuthShell>
    );
  }
  // Perfil y configuración completos sin paso pedido: un dueño con todo listo no vuelve a ver el onboarding (lo resuelve el efecto de arriba).
  if (!asked.current && !landed) return <LoadingState variant="fullScreen" />;

  const skip = () => {
    if (company_id) markOnboardingSkipped(company_id);
    navigate(exitTo, { replace: true });
  };

  const failure = (status: number | null, serverMessage?: string): string => {
    if (status === 400 && serverMessage && /ya existe/i.test(serverMessage)) return "Ya existe una startup con ese nombre. Prueba con otro.";
    if (status === 403) return "Solo el dueño de la startup puede hacer este cambio.";
    return "No pudimos guardar los datos. Revisa tu conexión y prueba de nuevo.";
  };

  const submitStep1 = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      let res: Response;
      try {
        res = await fetch(MANAGE_COMPANIES_URL, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ company_id, name: name.trim(), ...(stage ? { stage } : {}), ...(model ? { business_model: model } : {}) }),
        });
      } catch {
        setError("No pudimos conectar con CloudValley. Revisa tu conexión y prueba de nuevo.");
        return;
      }
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(failure(res.status, typeof data?.error === "string" ? data.error : undefined));
        return;
      }
      // El nombre y el de la startup viajan en la sesión: se refrescan para que el encabezado los muestre. Si falla, no bloquea el paso.
      await refreshSession();
      await qc.invalidateQueries({ queryKey: ["startup"] });
      setStep("2");
    } finally {
      setBusy(false);
    }
  };

  const submitStep2 = async () => {
    if (isSaving) return;
    setError(null);
    try {
      await save({
        ...(timezone ? { timezone } : {}),
        ...(format ? { number_format: format } : {}),
        ...(currency ? { base_currency: currency } : {}),
      });
      setStep("3");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No pudimos guardar la configuración. Prueba de nuevo.");
    }
  };

  const step1Ready = !!name.trim();
  const needsStage = !startup?.stage;
  const needsModel = !startup?.business_model;
  const formatChosen = format !== null;
  const currencySuggestion = suggestCurrency(suggestedZone);

  return (
    <AuthShell wide>
      <BrandHeader />
      <div className="mb-6 px-12">
        <div className="flex gap-2" aria-hidden="true">
          {STEPS.map((i) => (
            <div key={i} className={cn("h-1 flex-1 rounded-full", Number(i) <= Number(step) ? "bg-progress-fill" : "bg-border-strong")} />
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-text-secondary">Paso {step} de 3</p>
      </div>

      {step === "1" && (
        <div className="space-y-6">
          <AuthTitle
            long
            title={<>Completa el perfil de {name.trim() || company_name || "tu startup"}</>}
            subtitle="Son pocos datos. La industria la puedes agregar después en Configuración."
          />
          <div className="space-y-4">
            <TextField id="ob-name" label="Nombre de la startup" value={name} placeholder="Mi startup" onChange={(e) => setName(e.target.value)} />
            {needsStage && (
              <SelectField id="ob-stage" label="Etapa" value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">Elige una etapa</option>
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </SelectField>
            )}
            {needsModel && (
              <SelectField id="ob-model" label="Modelo de negocio" value={model} onChange={(e) => setModel(e.target.value)}>
                <option value="">Elige un modelo</option>
                {MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </SelectField>
            )}
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button variant="primary" size="lg" className="w-full" onClick={submitStep1} disabled={!step1Ready || busy}>
            {busy ? "Guardando…" : "Siguiente"}
          </Button>
          <StepActions onSkip={skip} />
        </div>
      )}

      {step === "2" && (
        <div className="space-y-6">
          <AuthTitle long title="Cómo leemos tus números y fechas" subtitle="Esto evita que una cifra se lea mal. Puedes cargar datos igual si lo dejas para después." />
          <div className="space-y-6">
            <fieldset className="space-y-2">
              <legend className="text-base font-medium mb-1">Formato de números</legend>
              <p className="text-xs text-text-secondary">
                {suggestedFormat
                  ? `Según tu navegador, lo más probable es ${FORMAT_PREVIEW[suggestedFormat]}. Confírmalo con un clic.`
                  : "No pudimos deducirlo de tu navegador. Elige cómo escribes los números."}
              </p>
              <div role="radiogroup" aria-label="Formato de números" className="grid gap-2 sm:grid-cols-2">
                {(["es", "en"] as NumberFormat[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={format === f}
                    onClick={() => setFormat(f)}
                    className={cn(
                      "hit-target text-left p-3 rounded-btn border focus-visible:outline-none focus-visible:shadow-focus",
                      format === f ? "border-text bg-surface-sidebar" : "border-border-control bg-surface-card hover:bg-btn-ghost-hover-bg"
                    )}
                  >
                    <div className="font-medium tabular-nums">{FORMAT_PREVIEW[f]}</div>
                    <div className="text-xs text-text-secondary mt-1">
                      {f === "es" ? "Punto para miles, coma para decimales" : "Coma para miles, punto para decimales"}
                      {suggestedFormat === f ? " · Sugerido" : ""}
                    </div>
                  </button>
                ))}
              </div>
            </fieldset>

            <FormField label="Huso horario" htmlFor="ob-timezone" helpText={suggestedZone ? `Sugerido por tu navegador: ${suggestedZone}.` : undefined}>
              <TimezoneCombobox id="ob-timezone" value={timezone} zones={zones} suggested={suggestedZone} onChange={setTimezone} />
            </FormField>

            <FormField
              label="Moneda base"
              htmlFor="ob-currency"
              helpText={
                currencySuggestion && currency === currencySuggestion
                  ? "Sugerida por tu huso horario. Puedes elegir otra en cada valor."
                  : "Se propone al cargar valores de dinero. Puedes elegir otra en cada valor."
              }
            >
              <CurrencyCombobox id="ob-currency" label="Moneda base" value={currency || null} suggested={currencySuggestion} onChange={setCurrency} />
            </FormField>
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          {!formatChosen && <p className="text-xs text-text-secondary text-center">Confirma el formato de números para guardar.</p>}
          <Button variant="primary" size="lg" className="w-full" onClick={submitStep2} disabled={!formatChosen || isSaving}>
            {isSaving ? "Guardando…" : "Guardar y seguir"}
          </Button>
          <StepActions onBack={() => setStep("1")} onSkip={skip} disabled={isSaving} />
        </div>
      )}

      {step === "3" && (
        <div className="space-y-6">
          <AuthTitle long title="Listo, ahora carga tu primer dato" subtitle="Con un mes de métricas ya puedes armar un Reporte y compartirlo con tu fondo." />
          <Button asChild variant="primary" size="lg" className="w-full">
            <Link to="/metrics?tab=explorer">Cargar mi primer dato</Link>
          </Button>
          <AuthLinks>
            <ActionLink asChild>
              <Link to="/reporting">Armar mi primer reporte</Link>
            </ActionLink>
            <ActionLink asChild>
              <Link to={exitTo}>Ir al inicio</Link>
            </ActionLink>
          </AuthLinks>
        </div>
      )}
    </AuthShell>
  );
}
