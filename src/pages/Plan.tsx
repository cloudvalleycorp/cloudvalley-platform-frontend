import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Mail } from "lucide-react";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { AppLayout } from "@/components/AppLayout";
import { LoadingState } from "@/components/LoadingState";
import { LoadingCard } from "@/components/LoadingCard";
import { LoadError } from "@/components/LoadError";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { IncludedFeatures, PremiumOffer } from "@/components/plan/PremiumValue";
import { FundPlanCard } from "@/components/investor/FundPlanCard";
import { NoOrganizationActions } from "@/components/NoOrganizationActions";
import { entityWords } from "@/lib/membership";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { errorStatus } from "@/lib/loadError";
import { AiUsageMeter } from "@/components/plan/AiUsageMeter";
import { StorageMeter } from "@/components/plan/StorageMeter";
import {
  ASSISTANT_UNAVAILABLE,
  ASSISTANT_UNVERIFIED,
  MEMBER_MANAGED_BY_OWNER,
  PREMIUM_CONTACT_CTA,
  PREMIUM_OFFER,
  describeStartupPlan,
} from "@/lib/planCopy";
import { assistantState } from "@/lib/assistantAvailability";
import { premiumInterestSubject, planContactMailto, startupPlanSubject, useMyPlanQuery } from "@/lib/plans";
import { originFromNavState, trackPlanInterest } from "@/lib/planAnalytics";

// "Tu plan" (D90, D101): informa y deriva. Sin precios, sin "Comprar" ni "Subir de plan", sin cuenta regresiva.
// La ruta es una sola; el contenido depende del rol. Startup (dueño y miembro): su plan y Premium.
// Fondo (dueño y miembro): plan, vigencia, cupos y uso de IA. El admin no tiene "Tu plan".
// El servidor decide el plan; acá solo se muestra.
export default function Plan() {
  const { user, loading, role, company_id, fund_id } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // D106: el plan es de la startup o del fondo. Sin organización no se pide get-plan: se explica y se ofrecen salidas.
  if ((role === "user" && !company_id) || (role === "investor" && !fund_id)) {
    return (
      <AppLayout>
        <NoOrganizationPlan role={role} />
      </AppLayout>
    );
  }
  if (role === "user") {
    return (
      <AppLayout>
        <StartupPlanContent />
      </AppLayout>
    );
  }
  if (role === "investor") {
    return (
      <AppLayout>
        <FundPlanContent />
      </AppLayout>
    );
  }
  // El admin (o un rol desconocido) no tiene "Tu plan": se explica en vez de redirigir en silencio.
  return <WrongRoleScreen area="account" />;
}

function PageShell({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <div className="page-container">
      <PageHeader title="Tu plan" subtitle={subtitle} />
      {children}
    </div>
  );
}

function PlanFact({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-text-secondary">{term}:</dt>
      <dd className="text-text">{value}</dd>
    </div>
  );
}

function NoOrganizationPlan({ role }: { role: "user" | "investor" }) {
  const w = entityWords(role === "investor");
  return (
    <PageShell subtitle={`El plan es ${w.ofThe} ${w.noun}.`}>
      <SectionCard title={`Todavía no formas parte de ${w.a} ${w.noun}`}>
        <p className="max-w-prose text-base text-text">Cuando formes parte de {w.a} {w.noun}, aquí vas a ver lo que incluye su plan.</p>
        <div className="mt-4">
          <NoOrganizationActions role={role} />
        </div>
      </SectionCard>
    </PageShell>
  );
}

function FundPlanContent() {
  return (
    <PageShell subtitle="Lo que tiene tu fondo hoy.">
      <FundPlanCard />
    </PageShell>
  );
}

function StartupPlanContent() {
  const { company_name } = useAuth();
  const location = useLocation();
  const query = useMyPlanQuery(true);
  useUnauthorizedRedirect(errorStatus(query.error));

  let content;
  if (query.isLoading) {
    content = <LoadingCard lines={4} />;
  } else if (query.isError || !query.data?.plan) {
    content = (
      <LoadError
        what="el plan"
        status={errorStatus(query.error)}
        onRetry={() => void query.refetch()}
        forbiddenHint="Solo el equipo de la startup puede ver su plan."
      />
    );
  } else {
    const plan = query.data.plan;
    const view = describeStartupPlan(plan);
    const isOwner = plan.can_manage;
    const showOffer = view.showPremiumBlock;
    const assistant = assistantState(query.data.ai_credits);
    const premium = plan.tier === "premium" && plan.state !== "expired";
    content = (
      // Dos columnas solo cuando hay oferta de Premium; sin ella, una sola con ancho de lectura (el contacto va dentro de la tarjeta).
      <div className={showOffer ? "grid items-start gap-6 lg:grid-cols-2" : "max-w-surface-xl"}>
        <SectionCard title={view.title}>
          {view.body && <p className="max-w-prose text-base text-text">{view.body}</p>}
          {/* Lo principal va a la vista, no plegado: hasta cuándo y, si hay, quién lo cubre. */}
          {!view.showRetry && (
            <dl className="mt-1 space-y-1 text-base">
              {view.stateLabel !== "Vigente" && <PlanFact term="Estado" value={view.stateLabel} />}
              {view.validity !== "Sin dato" && <PlanFact term="Vigencia" value={view.validity} />}
              {view.coveredBy && <PlanFact term="Cubierto por" value={view.coveredBy} />}
            </dl>
          )}
          {view.notice && <p className="mt-4 rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base">{view.notice}</p>}
          {!view.showRetry && (
            <div className="mt-5 space-y-5">
              <IncludedFeatures premium={premium} owner={isOwner} assistant={assistant !== "unavailable"} />
              {query.data.ai_credits && assistant === "available" && (
                <AiUsageMeter credits={query.data.ai_credits} audience={isOwner ? "owner" : "member"} hideContact data-testid="ai-usage" />
              )}
              {assistant === "unavailable" && <p className="text-base text-text-secondary">{ASSISTANT_UNAVAILABLE}</p>}
              {assistant === "unverified" && <p className="text-base text-text-secondary">{ASSISTANT_UNVERIFIED}</p>}
              <StorageMeter plan={query.data} hideNote />
            </div>
          )}
          {view.showRetry && (
            <>
              <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => void query.refetch()} disabled={query.isFetching}>
                Reintentar
              </Button>
            </>
          )}
          {/* Un solo contacto en la pantalla: si ya está el bloque de Premium, no se repite. */}
          {!showOffer && !view.showRetry && (
            isOwner ? (
              view.offerContact && (
                <div className="mt-5">
                  <Button asChild variant="outline">
                    <a href={planContactMailto(startupPlanSubject(company_name))}>
                      <Mail aria-hidden="true" /> Hablar con el equipo
                    </a>
                  </Button>
                </div>
              )
            ) : (
              <p className="mt-5 text-base text-text">{MEMBER_MANAGED_BY_OWNER}</p>
            )
          )}
        </SectionCard>

        {showOffer && (
          <PremiumOffer assistant={assistant !== "unavailable"}>
            {isOwner ? (
              <Button asChild>
                <a
                  href={planContactMailto(premiumInterestSubject(company_name))}
                  onClick={() => trackPlanInterest(view.analyticsState, originFromNavState(location.state))}
                >
                  <Mail aria-hidden="true" /> {PREMIUM_CONTACT_CTA}
                </a>
              </Button>
            ) : (
              <p className="text-base text-text">{PREMIUM_OFFER.member}</p>
            )}
          </PremiumOffer>
        )}
      </div>
    );
  }

  return <PageShell subtitle="Lo que tiene tu startup hoy.">{content}</PageShell>;
}
