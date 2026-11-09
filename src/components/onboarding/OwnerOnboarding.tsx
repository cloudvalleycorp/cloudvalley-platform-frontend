import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useStartup } from "@/hooks/useStartup";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { useUrlState } from "@/hooks/useUrlState";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/BrandMark";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { LoginRedirect } from "@/components/LoginRedirect";
import { FormField } from "@/components/FormField";
import { TimezoneCombobox } from "@/components/settings/TimezoneCombobox";
import { MANAGE_COMPANIES_URL } from "@/lib/membership";
import { API_BASE_URL } from "@/lib/apiConfig";
import { redirectToLogin, safeInternalPath } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { SUPPORTED_CURRENCIES } from "@/lib/financialData";
import type { NumberFormat } from "@/lib/companySettings";
import { FORMAT_PREVIEW, suggestCurrency, suggestNumberFormat, suggestTimezone } from "@/lib/onboardingRegion";
import { markOnboardingSkipped } from "@/lib/onboardingState";

const MANAGE_USERS_URL = `${API_BASE_URL}/manage-users`;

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

const SELECT_CLASS =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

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
    <p role="alert" className="flex items-start gap-2 text-sm text-destructive-dark">
      <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/**
 * Camino único de alta del dueño (D74). Tres pantallas:
 * 1) quién sos y tu startup (crea la startup o completa el perfil de la que ya existe),
 * 2) huso, formato de números y moneda (se puede dejar para después),
 * 3) la acción que cuenta: cargar el primer dato. Ningún paso bloquea la carga (D63).
 * El paso vive en la URL (?paso=): recargar lo conserva y Atrás vuelve al anterior.
 */
export function OwnerOnboarding() {
  const { user, loading: authLoading, role, isOrgViewer, isAdmin, company_id, is_owner, full_name, user_id, email, refreshSession } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useUrlState<Step>("paso", "1", { allowed: STEPS });
  const { startup, loading: startupLoading } = useStartup();
  const { settings, isLoading: settingsLoading, error: settingsError, refetch, save, isSaving } = useCompanySettings();

  const next = safeInternalPath(searchParams.get("next"));
  const hasPasoParam = searchParams.has("paso");
  const exitTo = next ?? "/dashboard";

  // Paso 1
  const [founderName, setFounderName] = useState("");
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [stage, setStage] = useState("");
  const [model, setModel] = useState("");
  const [cohortNumber, setCohortNumber] = useState("");
  const [cohortYear, setCohortYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Paso 2
  const suggestedZone = useMemo(suggestTimezone, []);
  const suggestedFormat = useMemo(() => suggestNumberFormat(), []);
  const [timezone, setTimezone] = useState<string | null>(suggestedZone);
  const [format, setFormat] = useState<NumberFormat | null>(null);
  const [currency, setCurrency] = useState<string>(() => suggestCurrency(suggestedZone) ?? "");

  // Recién creada acá: la sesión puede tardar un render en traer company_id, no hay que rebotar al paso 1.
  const createdHere = useRef(false);
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (seeded || !company_id || startupLoading) return;
    setSeeded(true);
    if (startup) {
      setName(startup.name ?? "");
      setIndustry(startup.industry ?? "");
      setCohortNumber(startup.cohort_number ? String(startup.cohort_number) : "");
      setCohortYear(startup.cohort_year ? String(startup.cohort_year) : "");
    }
  }, [seeded, company_id, startup, startupLoading]);
  useEffect(() => {
    if (full_name) setFounderName((prev) => prev || full_name);
  }, [full_name]);
  useEffect(() => {
    if (!settings) return;
    // Lo ya guardado manda sobre las sugerencias.
    if (settings.timezone) setTimezone(settings.timezone);
    if (settings.number_format) setFormat(settings.number_format);
    if (settings.base_currency) setCurrency(settings.base_currency);
  }, [settings]);
  // Sin startup todavía, los pasos 2 y 3 no tienen dónde guardar: se vuelve al 1.
  useEffect(() => {
    if (!authLoading && user && !company_id && !createdHere.current && step !== "1") setStep("1", { replace: true });
  }, [authLoading, user, company_id, step, setStep]);

  const zones = useMemo(() => timezoneList([suggestedZone, timezone]), [suggestedZone, timezone]);

  if (authLoading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (isOrgViewer) return <Navigate to="/portfolio" replace />;
  if (isAdmin || role !== "user") return <Navigate to="/" replace />;
  // Quien entró por invitación como miembro no es dueño: no pasa por el alta de dueño.
  if (company_id && !is_owner) return <Navigate to="/dashboard" replace />;

  const hasCompany = !!company_id;
  if (hasCompany) {
    if (startupLoading || settingsLoading) return <LoadingState variant="fullScreen" />;
    if (settingsError || !settings) {
      return (
        <div className="min-h-screen bg-background flex items-center justify-center px-6">
          <BrandMark />
          <div className="max-w-sm">
            <LoadError
              what="la configuración de tu startup"
              status={(settingsError as { status?: number | null } | null)?.status ?? null}
              onRetry={() => void refetch()}
            />
          </div>
        </div>
      );
    }
    // Perfil completo y sin paso pedido: un dueño con todo configurado no vuelve a ver el onboarding.
    if (settings.missing.length === 0 && !hasPasoParam) return <Navigate to={exitTo} replace />;
  }

  const skip = () => {
    if (company_id) markOnboardingSkipped(company_id);
    navigate(exitTo, { replace: true });
  };

  const failure = (status: number | null, serverMessage?: string): string => {
    if (status === 400 && serverMessage && /ya existe/i.test(serverMessage)) return "Ya existe una startup con ese nombre. Probá con otro.";
    if (status === 403) return "Solo el dueño de la startup puede hacer este cambio.";
    return "No pudimos guardar los datos. Revisá tu conexión y probá de nuevo.";
  };

  const saveFounderName = async (): Promise<boolean> => {
    const n = founderName.trim();
    if (!n || n === (full_name ?? "")) return true;
    if (!user_id) {
      setError("Todavía no se cargó tu cuenta. Esperá un segundo y probá de nuevo.");
      return false;
    }
    let res: Response;
    try {
      res = await fetch(MANAGE_USERS_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id, full_name: n }),
      });
    } catch {
      setError("No pudimos guardar tu nombre. Revisá tu conexión y probá de nuevo.");
      return false;
    }
    if (res.status === 401) {
      redirectToLogin();
      return false;
    }
    if (!res.ok) {
      setError("No pudimos guardar tu nombre. Probá de nuevo.");
      return false;
    }
    return true;
  };

  const submitStep1 = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!(await saveFounderName())) return;
      const cohort = {
        cohort_number: cohortNumber ? Number(cohortNumber) : null,
        cohort_year: cohortYear ? Number(cohortYear) : null,
      };
      let res: Response;
      try {
        res = hasCompany
          ? await fetch(MANAGE_COMPANIES_URL, {
              method: "PATCH",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ company_id, name: name.trim(), industry: industry.trim() || null, ...cohort }),
            })
          : await fetch(MANAGE_COMPANIES_URL, {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "create_own_with_profile",
                name: name.trim(),
                industry: industry.trim(),
                stage,
                business_model: model,
                target_raise_usd: null,
                ...cohort,
              }),
            });
      } catch {
        setError("No pudimos conectar con CloudValley. Revisá tu conexión y probá de nuevo.");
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
      // company_id todavía no está en la cookie: sin refrescar, las pantallas siguientes ven a la persona sin startup.
      const refreshed = await refreshSession();
      await qc.invalidateQueries({ queryKey: ["startup"] });
      if (!refreshed) {
        setError("Creamos tu startup, pero no pudimos actualizar tu sesión. Recargá la página para seguir.");
        return;
      }
      createdHere.current = true;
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
      setError(e instanceof Error && e.message ? e.message : "No pudimos guardar la configuración. Probá de nuevo.");
    }
  };

  const step1Ready = !!name.trim() && (hasCompany || (!!industry.trim() && !!stage && !!model));
  const formatChosen = format !== null;
  const currencySuggestion = suggestCurrency(suggestedZone);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6 py-12">
      <BrandMark />
      <div className="w-full max-w-xl">
        <div className="flex gap-1.5 mb-8" aria-hidden="true">
          {STEPS.map((i) => (
            <div key={i} className={cn("h-0.5 flex-1 rounded-full transition-all duration-150", Number(i) <= Number(step) ? "bg-foreground" : "bg-border")} />
          ))}
        </div>
        <div className="text-xs text-muted-foreground mb-2">Paso {step} de 3</div>

        {step === "1" && (
          <div className="animate-fade-in space-y-6">
            <div>
              <h1 className="text-2xl font-medium tracking-tight">Contanos de tu startup</h1>
              <p className="text-sm text-muted-foreground mt-2">Son pocos datos y los podés cambiar después desde Configuración.</p>
            </div>
            <div className="space-y-4">
              <FormField label="Tu nombre (opcional)" htmlFor="ob-founder">
                <Input id="ob-founder" value={founderName} onChange={(e) => setFounderName(e.target.value)} className="h-11" autoComplete="name" />
              </FormField>
              <div className="text-xs text-muted-foreground">
                Email de la cuenta: <span className="text-foreground">{email ?? "—"}</span>
              </div>
              <FormField label="Nombre de la startup" htmlFor="ob-name">
                <Input id="ob-name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
              </FormField>
              <FormField label={hasCompany ? "Industria (opcional)" : "Industria"} htmlFor="ob-industry" helpText="Por ejemplo Fintech o HealthTech.">
                <Input id="ob-industry" value={industry} onChange={(e) => setIndustry(e.target.value)} className="h-11" />
              </FormField>
              {!hasCompany && (
                <>
                  <FormField label="Etapa" htmlFor="ob-stage">
                    <select id="ob-stage" value={stage} onChange={(e) => setStage(e.target.value)} className={SELECT_CLASS}>
                      <option value="">Elegí una etapa</option>
                      {STAGES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Modelo de negocio" htmlFor="ob-model">
                    <select id="ob-model" value={model} onChange={(e) => setModel(e.target.value)} className={SELECT_CLASS}>
                      <option value="">Elegí un modelo</option>
                      {MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </>
              )}
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Cohorte (opcional)" htmlFor="ob-cohort-number">
                  <Input id="ob-cohort-number" type="number" min="1" value={cohortNumber} onChange={(e) => setCohortNumber(e.target.value)} className="h-11" />
                </FormField>
                <FormField label="Año del programa (opcional)" htmlFor="ob-cohort-year">
                  <Input id="ob-cohort-year" type="number" min="2000" max="2100" value={cohortYear} onChange={(e) => setCohortYear(e.target.value)} className="h-11" />
                </FormField>
              </div>
            </div>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div className="flex items-center justify-between gap-3 pt-2">
              {hasCompany ? (
                <Button type="button" variant="ghost" className="min-h-11" onClick={skip}>
                  Completar después
                </Button>
              ) : (
                <span />
              )}
              <Button type="button" className="min-h-11" onClick={submitStep1} disabled={!step1Ready || busy}>
                {busy ? (hasCompany ? "Guardando…" : "Creando tu startup…") : "Siguiente"}
              </Button>
            </div>
          </div>
        )}

        {step === "2" && (
          <div className="animate-fade-in space-y-6">
            <div>
              <h1 className="text-2xl font-medium tracking-tight">Cómo leemos tus números y fechas</h1>
              <p className="text-sm text-muted-foreground mt-2">
                Esto evita que una cifra se lea mal. Podés cargar datos igual si lo dejás para después.
              </p>
            </div>
            <div className="space-y-6">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium mb-1">Formato de números</legend>
                <p className="text-xs text-muted-foreground">
                  {suggestedFormat
                    ? `Según tu navegador, lo más probable es ${FORMAT_PREVIEW[suggestedFormat]}. Confirmalo con un clic.`
                    : "No pudimos deducirlo de tu navegador. Elegí cómo escribís los números."}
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
                        "min-h-11 text-left p-3 rounded-lg border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                        format === f ? "border-foreground bg-surface" : "border-border hover:border-foreground/30"
                      )}
                    >
                      <div className="font-medium tabular-nums">{FORMAT_PREVIEW[f]}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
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
                    ? "Sugerida por tu huso horario. Podés elegir otra en cada valor."
                    : "Se propone al cargar valores de dinero. Podés elegir otra en cada valor."
                }
              >
                <select id="ob-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={cn(SELECT_CLASS, "sm:w-48")}>
                  <option value="">Elegí una moneda</option>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
            {error && <ErrorNote>{error}</ErrorNote>}
            {!formatChosen && <p className="text-xs text-muted-foreground">Confirmá el formato de números para guardar.</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setStep("1")} disabled={isSaving}>
                Atrás
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" className="min-h-11" onClick={skip} disabled={isSaving}>
                  Completar después
                </Button>
                <Button type="button" className="min-h-11" onClick={submitStep2} disabled={!formatChosen || isSaving}>
                  {isSaving ? "Guardando…" : "Guardar y seguir"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {step === "3" && (
          <div className="animate-fade-in space-y-6">
            <div>
              <h1 className="text-2xl font-medium tracking-tight">Listo, ahora cargá tu primer dato</h1>
              <p className="text-sm text-muted-foreground mt-2">
                Con un mes de métricas ya podés armar un Reporte y compartirlo con tu fondo.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild className="min-h-11">
                <Link to="/metrics?tab=explorer">Cargar mi primer dato</Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11">
                <Link to="/reporting">Armar mi primer reporte</Link>
              </Button>
            </div>
            <div>
              <Button asChild variant="ghost" className="min-h-11">
                <Link to={exitTo}>Ir al inicio</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
