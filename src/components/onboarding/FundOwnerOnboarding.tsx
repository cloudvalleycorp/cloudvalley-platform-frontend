import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Mail } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useUrlState } from "@/hooks/useUrlState";
import { useImageUpload } from "@/hooks/useImageUpload";
import { useMetricRequirements } from "@/hooks/useMetricRequirements";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/BrandMark";
import { FormField } from "@/components/FormField";
import { ImageUploadField } from "@/components/ImageUploadField";
import { LoadError } from "@/components/LoadError";
import { LoadingState } from "@/components/LoadingState";
import { LoginRedirect } from "@/components/LoginRedirect";
import { describeFundPlan } from "@/lib/fundPlan";
import { seatsSummary, useFundSeatsQuery } from "@/lib/fundSeats";
import { isFundProfileComplete, myFundProfileKey, saveFundProfile, useMyFundProfile } from "@/lib/fundProfile";
import { errorStatus } from "@/lib/loadError";
import { redirectToLogin, safeInternalPath } from "@/lib/navigation";
import { markFundOnboardingSkipped } from "@/lib/onboardingState";
import { saveOwnName } from "@/lib/ownName";
import { planContactMailto, useMyPlanQuery } from "@/lib/plans";
import { cn } from "@/lib/utils";

// Onboarding del dueño de un fondo (spec mvp-planes-seats-y-cobros 6.12). Trato de tú (D104). Tres pasos, ninguno bloquea el uso:
//  1 Perfil del fondo: solo los campos que existen en manage-funds (vertical, sitio, LinkedIn, descripción, logo). No hay tesis ni ticket.
//  2 Criterios: lleva a /requisitos (lo único existente parecido a criterios).
//  3 Conectar startups: el estado del plan y las vías reales, con "N de M". Sin plan, solo el estado pendiente y cómo contactar.
// El paso vive en la URL (?paso=) y cada paso se omite al entrar si ya está completo.

const STEPS = ["1", "2", "3"] as const;
type Step = (typeof STEPS)[number];

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function ErrorNote({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-destructive-dark">
      <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

const SECTIONS: { to: string; label: string; text: string }[] = [
  { to: "/overview", label: "Overview", text: "el resumen de tu portfolio" },
  { to: "/portfolio", label: "Portfolio", text: "las startups conectadas y sus métricas" },
  { to: "/tasks", label: "Tasks", text: "las tareas que pediste a tus startups" },
  { to: "/requisitos", label: "Requisitos", text: "las métricas que pides reportar" },
  { to: "/plan", label: "Tu plan", text: "la vigencia de tu plan, tus lugares disponibles y tu uso de IA" },
];

export function FundOwnerOnboarding() {
  const { user, loading: authLoading, role, fund_id, is_owner, fund_name, full_name, user_id, email, refreshSession } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useUrlState<Step>("paso", "1", { allowed: STEPS });
  const next = safeInternalPath(searchParams.get("next"));
  const exitTo = next ?? "/overview";
  const asked = useRef(searchParams.has("paso"));

  const isFundOwner = role === "investor" && !!fund_id && !!is_owner;
  const profileQuery = useMyFundProfile(isFundOwner);
  const profile = profileQuery.data;
  const reqs = useMetricRequirements();
  const requirementsDone = reqs.requirements.length > 0;

  // Borradores del paso 1, sembrados una sola vez con lo ya guardado.
  const [founderName, setFounderName] = useState("");
  const [vertical, setVertical] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seeded = useRef(false);
  const [landed, setLanded] = useState(false);
  const { upload: uploadLogo, uploading: uploadingLogo } = useImageUpload({ kind: "logo", fundId: fund_id ?? "" });

  useEffect(() => {
    if (seeded.current || !profile) return;
    seeded.current = true;
    setVertical(profile.vertical ?? "");
    setWebsiteUrl(profile.website_url ?? "");
    setLinkedinUrl(profile.linkedin_url ?? "");
    setDescription(profile.description ?? "");
  }, [profile]);
  useEffect(() => {
    if (full_name) setFounderName((prev) => prev || full_name);
  }, [full_name]);

  // Al entrar sin ?paso=, se salta lo que ya está completo. Con ?paso= se respeta el paso pedido (retomar).
  useEffect(() => {
    if (landed || !profile || reqs.loading) return;
    if (!asked.current) {
      const p1 = isFundProfileComplete(profile);
      if (p1 && requirementsDone) {
        navigate(exitTo, { replace: true });
        return;
      }
      if (p1) setStep("2", { replace: true });
    }
    setLanded(true);
  }, [landed, profile, reqs.loading, requirementsDone, navigate, exitTo, setStep]);

  if (authLoading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // Miembros y otros roles no pasan por el onboarding del dueño: el miembro tiene su tarjeta en el inicio.
  if (!isFundOwner) return <Navigate to="/" replace />;
  if (profileQuery.isLoading || (profile && !landed && !asked.current)) return <LoadingState variant="fullScreen" />;
  if (profileQuery.isError || !profile) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <BrandMark />
        <div className="max-w-sm">
          <LoadError what="el perfil de tu fondo" status={errorStatus(profileQuery.error)} onRetry={() => void profileQuery.refetch()} />
        </div>
      </div>
    );
  }

  const fundLabel = profile.name || fund_name || "tu fondo";
  const skip = () => {
    if (fund_id) markFundOnboardingSkipped(fund_id);
    navigate(exitTo, { replace: true });
  };

  const submitStep1 = async () => {
    if (busy || !fund_id) return;
    setBusy(true);
    setError(null);
    try {
      const n = founderName.trim();
      if (n && n !== (full_name ?? "")) {
        if (!user_id) {
          setError("Todavía no se cargó tu cuenta. Espera un segundo y prueba de nuevo.");
          return;
        }
        const named = await saveOwnName(user_id, n);
        if (named.status === 401) return redirectToLogin();
        if (!named.ok) {
          setError("No pudimos guardar tu nombre. Revisa tu conexión y prueba de nuevo.");
          return;
        }
      }
      const saved = await saveFundProfile(fund_id, { vertical, website_url: websiteUrl, linkedin_url: linkedinUrl, description }, profile.updated_at);
      if (saved.status === 401) return redirectToLogin();
      if (!saved.ok) {
        setError(saved.message);
        return;
      }
      await qc.invalidateQueries({ queryKey: myFundProfileKey });
      void refreshSession();
      setStep(requirementsDone ? "3" : "2");
    } finally {
      setBusy(false);
    }
  };

  const onLogo = async (file: File) => {
    const ok = await uploadLogo(file);
    // Subir el logo cambia la versión del perfil: se vuelve a leer para que el guardado no choque con ella.
    if (ok) await qc.invalidateQueries({ queryKey: myFundProfileKey });
  };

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
              <h1 className="text-2xl font-medium tracking-tight">Completa el perfil de {fundLabel}</h1>
              <p className="text-sm text-muted-foreground mt-2">
                Las startups ven este perfil cuando se conectan con tu fondo. Todo es opcional y lo puedes cambiar después desde Configuración.
              </p>
            </div>
            <div className="space-y-4">
              <FormField label="Tu nombre (opcional)" htmlFor="fob-name">
                <Input id="fob-name" value={founderName} onChange={(e) => setFounderName(e.target.value)} className="h-11" autoComplete="name" />
              </FormField>
              <div className="text-xs text-muted-foreground">
                Correo de la cuenta: <span className="text-foreground">{email ?? "Sin dato"}</span>
              </div>
              <ImageUploadField
                imageUrl={profile.logo_url}
                fallback={fundLabel.trim().slice(0, 2).toUpperCase()}
                shape="square"
                size={56}
                uploading={uploadingLogo}
                onSelect={onLogo}
                hint="Logo del fondo. PNG, JPG o WEBP, hasta 5MB."
              />
              <FormField label="Vertical" htmlFor="fob-vertical" helpText="Por ejemplo Fintech o Climate.">
                <Input id="fob-vertical" value={vertical} onChange={(e) => setVertical(e.target.value)} className="h-11" maxLength={120} />
              </FormField>
              <FormField label="Sitio web" htmlFor="fob-website">
                <Input id="fob-website" type="url" inputMode="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} className="h-11" placeholder="https://" />
              </FormField>
              <FormField label="LinkedIn" htmlFor="fob-linkedin">
                <Input id="fob-linkedin" type="url" inputMode="url" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} className="h-11" placeholder="https://www.linkedin.com/company/" />
              </FormField>
              <FormField label="Descripción" htmlFor="fob-description" helpText="Hasta 1000 caracteres.">
                <Textarea id="fob-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={1000} className={TEXTAREA_CLASS} />
              </FormField>
            </div>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div className="flex items-center justify-between gap-3 pt-2">
              <Button type="button" variant="ghost" className="min-h-11" onClick={skip} disabled={busy}>
                Completar después
              </Button>
              <Button type="button" className="min-h-11" onClick={submitStep1} disabled={busy || uploadingLogo}>
                {busy ? "Guardando…" : "Guardar y seguir"}
              </Button>
            </div>
          </div>
        )}

        {step === "2" && (
          <div className="animate-fade-in space-y-6">
            <div>
              <h1 className="text-2xl font-medium tracking-tight">Qué quieres que reporten tus startups</h1>
              <p className="text-sm text-muted-foreground mt-2">
                En Requisitos defines las métricas que pides a las startups conectadas. Es opcional y lo puedes hacer cuando quieras.
              </p>
            </div>
            {requirementsDone && <p className="text-sm text-foreground">Tu fondo ya tiene requisitos definidos.</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setStep("1")}>
                Atrás
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => setStep("3")}>
                  Omitir
                </Button>
                <Button asChild className="min-h-11">
                  <Link to="/requisitos">Definir ahora</Link>
                </Button>
              </div>
            </div>
          </div>
        )}

        {step === "3" && <ConnectStep fundName={fundLabel} exitTo={exitTo} onBack={() => setStep("2")} />}
      </div>
    </div>
  );
}

function ConnectStep({ fundName, exitTo, onBack }: { fundName: string; exitTo: string; onBack: () => void }) {
  const planQuery = useMyPlanQuery(true);
  const seats = useFundSeatsQuery(true);
  const fp = planQuery.data?.fund_plan;
  const view = fp ? describeFundPlan(fp) : null;

  let plan: ReactNode;
  if (planQuery.isLoading) {
    plan = <LoadingState variant="inline" label="Cargando el estado de tu plan…" />;
  } else if (planQuery.isError || !fp || !view) {
    plan = <LoadError what="el plan de tu fondo" status={errorStatus(planQuery.error)} onRetry={() => void planQuery.refetch()} />;
  } else if (fp.state === "not_configured") {
    plan = (
      <div className="rounded-lg border border-border bg-surface px-4 py-3 space-y-3" data-testid="fund-plan-pending">
        <p className="text-sm font-medium text-foreground">Tu fondo está pendiente de plan</p>
        <p className="text-sm text-foreground">Escribe a team@cloudvalley.vc para activarlo. Hasta entonces no puedes invitar ni conectar startups.</p>
        <Button asChild variant="outline" className="min-h-11">
          <a href={planContactMailto(`Fondo pendiente de plan: ${fundName}`)}>
            <Mail size={14} aria-hidden="true" /> Escribir al equipo
          </a>
        </Button>
      </div>
    );
  } else if (fp.state === "check_failed") {
    plan = (
      <div className="space-y-3">
        <p className="text-sm text-foreground">{view.stateText}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void planQuery.refetch()} disabled={planQuery.isFetching}>
          Reintentar
        </Button>
      </div>
    );
  } else if (fp.state === "expired") {
    plan = (
      <div className="rounded-lg border border-border bg-surface px-4 py-3 space-y-2" data-testid="fund-plan-expired">
        <p className="text-sm text-foreground">{view.stateText}</p>
        {view.cause && <p className="text-sm text-foreground">{view.cause}</p>}
      </div>
    );
  } else {
    plan = (
      <div className="space-y-4" data-testid="fund-connect-ways">
        <p className="text-sm text-foreground">{view.stateText}</p>
        <dl className="text-sm space-y-1">
          <div>
            <dt className="text-xs text-muted-foreground">Startups conectadas</dt>
            <dd className="text-foreground">{view.slotsSummary ?? "Sin dato"}</dd>
          </div>
          {seats.data && (
            <div>
              <dt className="text-xs text-muted-foreground">Seats Premium</dt>
              <dd className="text-foreground">{seatsSummary(seats.data.quota)}</dd>
            </div>
          )}
        </dl>
        <ul className="list-disc pl-5 text-sm text-foreground space-y-1">
          {fp.invitations_enabled !== false && <li>Invita a una startup por correo.</li>}
          <li>Solicita la conexión de una startup que ya usa CloudValley.</li>
          <li>Asigna seats Premium a tus startups conectadas.</li>
        </ul>
        <Button asChild className="min-h-11">
          <Link to="/conexiones">Ir a Conexiones</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <h1 className="text-2xl font-medium tracking-tight">Conecta tus startups</h1>
        <p className="text-sm text-muted-foreground mt-2">Así empiezas a ver lo que cada startup comparte con {fundName}.</p>
      </div>
      {plan}
      <div>
        <h2 className="text-xs font-medium text-foreground uppercase tracking-wide mb-2">Dónde encontrar cada cosa</h2>
        <ul className="space-y-1 text-sm">
          {SECTIONS.map((s) => (
            <li key={s.to}>
              <Link to={s.to} className="font-medium text-foreground underline underline-offset-2 hover:no-underline">
                {s.label}
              </Link>
              <span className="text-muted-foreground">: {s.text}.</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-center justify-between gap-3 pt-2">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onBack}>
          Atrás
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link to={exitTo}>Ir al inicio</Link>
        </Button>
      </div>
    </div>
  );
}
