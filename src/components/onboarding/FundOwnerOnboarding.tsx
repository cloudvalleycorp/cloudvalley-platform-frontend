import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Mail } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useUrlState } from "@/hooks/useUrlState";
import { useImageUpload } from "@/hooks/useImageUpload";
import { useMetricRequirements } from "@/hooks/useMetricRequirements";
import { ActionLink, Button, Card, TextAreaField, TextField } from "@/components/ds";
import { AuthShell, AuthTitle } from "@/components/brand/AuthShell";
import { StepActions } from "@/components/onboarding/StepActions";
import { BrandHeader } from "@/components/brand/BrandHeader";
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
import { planContactMailto, useMyPlanQuery } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { BrandName } from "@/components/brand/BrandName";

// Onboarding del dueño de un fondo (spec mvp-planes-seats-y-cobros 6.12). Trato de tú (D104). Tres pasos, ninguno bloquea el uso:
//  1 Perfil del fondo: solo los campos que existen en manage-funds (vertical, sitio, LinkedIn, descripción, logo). No hay tesis ni ticket.
//  2 Criterios: lleva a /requisitos (lo único existente parecido a criterios).
//  3 Conectar startups: el estado del plan y las vías reales, con "N de M". Sin plan, solo el estado pendiente y cómo contactar.
// El paso vive en la URL (?step=) y cada paso se omite al entrar si ya está completo.

const STEPS = ["1", "2", "3"] as const;
type Step = (typeof STEPS)[number];

function ErrorNote({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-base text-danger">
      <AlertCircle size={16} strokeWidth={1.5} className="mt-1 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

const SECTIONS: { to: string; label: string; text: string }[] = [
  { to: "/overview", label: "Resumen", text: "la vista general de tu portfolio" },
  { to: "/portfolio", label: "Portfolio", text: "las startups conectadas y sus métricas" },
  { to: "/tasks", label: "Tareas", text: "las tareas que has pedido a tus startups" },
  { to: "/requisitos", label: "Requisitos", text: "las métricas que pides reportar" },
  { to: "/plan", label: "Tu plan", text: "la vigencia de tu plan, tus lugares disponibles y tu uso de IA" },
];

export function FundOwnerOnboarding() {
  const { user, loading: authLoading, role, fund_id, is_owner, fund_name, refreshSession } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useUrlState<Step>("step", "1", { allowed: STEPS });
  const next = safeInternalPath(searchParams.get("next"));
  const exitTo = next ?? "/overview";
  const asked = useRef(searchParams.has("step"));

  const isFundOwner = role === "investor" && !!fund_id && !!is_owner;
  const profileQuery = useMyFundProfile(isFundOwner);
  const profile = profileQuery.data;
  const reqs = useMetricRequirements();
  const requirementsDone = reqs.requirements.length > 0;

  // Borradores del paso 1, sembrados una sola vez con lo ya guardado.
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

  // Al entrar sin ?step=, se salta lo que ya está completo. Con ?step= se respeta el paso pedido (retomar).
  useEffect(() => {
    if (landed || !profile) return;
    // Sin ?step= y con el perfil incompleto el paso 1 se muestra ya: no depende de los requisitos (si fallan, no deja sin salida).
    if (!asked.current && !isFundProfileComplete(profile)) {
      setLanded(true);
      return;
    }
    // Si los requisitos no cargaron no se sabe si ya existen: ni se salta el paso ni se sale del onboarding.
    if (reqs.loading || reqs.isError) return;
    if (!asked.current) {
      const p1 = isFundProfileComplete(profile);
      if (p1 && requirementsDone) {
        navigate(exitTo, { replace: true });
        return;
      }
      if (p1) setStep("2", { replace: true });
    }
    setLanded(true);
  }, [landed, profile, reqs.loading, reqs.isError, requirementsDone, navigate, exitTo, setStep]);

  // Se marca "visto" al mostrarse al dueño: toda salida (botón, enlace, otra pestaña) evita que el Resumen vuelva a forzarlo.
  useEffect(() => {
    // Con el perfil leído ya hay pantalla (el paso, o el aviso de requisitos si el perfil está completo); `landed` suma el caso del paso elegido.
    if ((landed || !!profile) && isFundOwner && fund_id) markFundOnboardingSkipped(fund_id);
  }, [landed, profile, isFundOwner, fund_id]);

  if (authLoading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // Miembros y otros roles no pasan por el onboarding del dueño: el miembro tiene su tarjeta en el inicio.
  if (!isFundOwner) return <Navigate to="/" replace />;
  const skip = () => {
    if (fund_id) markFundOnboardingSkipped(fund_id);
    navigate(exitTo, { replace: true });
  };
  if (profile && isFundProfileComplete(profile) && reqs.isError && !landed) {
    return (
      <AuthShell>
        <BrandHeader />
        <div className="space-y-6" data-testid="onboarding-load-error">
          <LoadError what="los requisitos de tu fondo" status={reqs.errorStatus} onRetry={reqs.retry} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." />
          <StepActions onSkip={skip} skipLabel="Ir al inicio" />
        </div>
      </AuthShell>
    );
  }
  if (profileQuery.isLoading || (profile && !landed && !asked.current)) return <LoadingState variant="fullScreen" />;
  if (profileQuery.isError || !profile) {
    return (
      <AuthShell>
        <BrandHeader />
        <div className="space-y-6" data-testid="onboarding-load-error">
          <LoadError what="el perfil de tu fondo" status={errorStatus(profileQuery.error)} onRetry={() => void profileQuery.refetch()} />
          <StepActions onSkip={skip} skipLabel="Ir al inicio" />
        </div>
      </AuthShell>
    );
  }

  const fundLabel = profile.name || fund_name || "tu fondo";

  const submitStep1 = async () => {
    if (busy || !fund_id) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveFundProfile(fund_id, profile.name || fund_name || "", { vertical, website_url: websiteUrl, linkedin_url: linkedinUrl, description }, profile.updated_at);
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
            title={<>Completa el perfil de {fundLabel}</>}
            subtitle="Las startups ven este perfil cuando se conectan con tu fondo. Todo es opcional y lo puedes cambiar después desde Configuración."
          />
          <div className="space-y-4">
            <ImageUploadField
              imageUrl={profile.logo_url}
              fallback={fundLabel.trim().slice(0, 2).toUpperCase()}
              shape="square"
              size={56}
              uploading={uploadingLogo}
              onSelect={onLogo}
              hint="Logo del fondo. PNG, JPG o WEBP, hasta 5MB."
            />
            <TextField id="fob-vertical" label="Vertical" hint="Por ejemplo Fintech o Climate." value={vertical} onChange={(e) => setVertical(e.target.value)} maxLength={120} />
            <TextAreaField id="fob-description" label="Descripción" hint="Hasta 1000 caracteres." value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={1000} />
            <details className="group rounded-btn border border-border px-3" open={!!websiteUrl || !!linkedinUrl}>
              <summary className="flex min-h-control-touch cursor-pointer items-center text-base font-medium">Más datos (opcional)</summary>
              <div className="space-y-4 pb-3">
                <TextField id="fob-website" label="Sitio web" type="url" inputMode="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://" />
                <TextField id="fob-linkedin" label="LinkedIn" type="url" inputMode="url" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://www.linkedin.com/company/" />
              </div>
            </details>
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button variant="primary" size="lg" className="w-full" onClick={submitStep1} disabled={busy || uploadingLogo}>
            {busy ? "Guardando…" : "Guardar y seguir"}
          </Button>
          <StepActions onSkip={skip} disabled={busy} />
        </div>
      )}

      {step === "2" && (
        <div className="space-y-6">
          <AuthTitle
            long
            title="Qué quieres que reporten tus startups"
            subtitle="En Requisitos defines las métricas que pides a las startups conectadas. Es opcional y lo puedes hacer cuando quieras."
          />
          {requirementsDone && <p className="text-base text-text text-center">Tu fondo ya tiene requisitos definidos.</p>}
          <Button asChild variant="primary" size="lg" className="w-full">
            <Link to="/requisitos">Definir requisitos</Link>
          </Button>
          <StepActions onBack={() => setStep("1")} onSkip={() => setStep("3")} skipLabel="Omitir" />
        </div>
      )}

      {step === "3" && <ConnectStep fundName={fundLabel} onExit={skip} onBack={() => setStep("2")} />}
    </AuthShell>
  );
}

function ConnectStep({ fundName, onExit, onBack }: { fundName: string; onExit: () => void; onBack: () => void }) {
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
      <Card data-testid="fund-plan-pending">
        <p className="font-medium">Tu fondo está pendiente de plan</p>
        <p>Escríbenos para activarlo. Hasta entonces no puedes invitar ni conectar startups.</p>
        <Button asChild className="self-start">
          <a href={planContactMailto(`Fondo pendiente de plan: ${fundName}`)}>
            <Mail aria-hidden="true" /> Escribir al equipo
          </a>
        </Button>
      </Card>
    );
  } else if (fp.state === "check_failed") {
    plan = (
      <div className="space-y-3">
        <p className="text-base text-text">{view.stateText}</p>
        <Button onClick={() => void planQuery.refetch()} disabled={planQuery.isFetching}>
          Reintentar
        </Button>
      </div>
    );
  } else if (fp.state === "expired") {
    plan = (
      <Card data-testid="fund-plan-expired">
        <p>{view.stateText}</p>
        {view.cause && <p>{view.cause}</p>}
        <Button asChild className="self-start">
          <a href={planContactMailto(`Plan vencido del fondo: ${fundName}`)}>
            <Mail aria-hidden="true" /> Escribir al equipo
          </a>
        </Button>
      </Card>
    );
  } else {
    plan = (
      <div className="space-y-4" data-testid="fund-connect-ways">
        {view.stateText && <p className="text-base text-text">{view.stateText}</p>}
        {view.cause && (
          <p className="text-base text-text">
            {view.cause}
            {fp.invitations_enabled !== false && " Puedes invitar ahora, pero no podrán aceptar hasta que haya un lugar disponible."}
          </p>
        )}
        <dl className="text-base space-y-1">
          <div>
            <dt className="text-xs text-text-secondary">Startups conectadas</dt>
            <dd className="text-text">{view.slotsSummary ?? "Sin dato"}</dd>
          </div>
          {seats.data && (
            <div>
              <dt className="text-xs text-text-secondary">Cobertura Premium</dt>
              <dd className="text-text">{seatsSummary(seats.data.quota)}</dd>
            </div>
          )}
        </dl>
        <ul className="list-disc pl-5 text-base text-text space-y-1">
          {fp.invitations_enabled !== false && <li>Invita a una startup por correo.</li>}
          <li>Solicita la conexión de una startup que ya usa <BrandName />.</li>
          <li>Asigna cobertura Premium a tus startups conectadas.</li>
        </ul>
        <Button asChild variant="primary" size="lg" className="w-full">
          <Link to="/conexiones">Ir a Conexiones</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AuthTitle long title="Conecta tus startups" subtitle={`Así empiezas a ver lo que cada startup comparte con ${fundName}.`} />
      {plan}
      <div>
        <h2 className="text-base font-semibold text-text mb-2">Dónde encontrar cada cosa</h2>
        <ul className="touch-link-list space-y-1 text-base">
          {SECTIONS.map((s) => (
            <li key={s.to}>
              <span>
                <ActionLink asChild>
                  <Link to={s.to}>{s.label}</Link>
                </ActionLink>
                <span className="text-text-secondary">: {s.text}.</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <StepActions onBack={onBack} onSkip={onExit} skipLabel="Ir al inicio" />
    </div>
  );
}
